'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'

/** Datos que el asesor tipea al emitir. El número lo asigna la BD. */
export interface IssueInvoiceInput {
  customer_name: string
  customer_tax_id?: string | null
  amount_usd: number
  amount_bob?: number | null
  exchange_rate?: number | null
  issued_at?: string | null
  notes?: string | null
  series?: string
}

export type IssueInvoiceResult =
  | { id: string; number: number; series: string; error?: undefined }
  | { id?: undefined; number?: undefined; series?: undefined; error: string }

/**
 * Emite la factura de una cotización final.
 *
 * El número sale de `next_invoice_number()`, que es atómico
 * (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING` sobre `invoice_counters`).
 * NO se usa una sequence: una sequence es no-transaccional y dejaría huecos en
 * la numeración al hacer rollback, que en facturación es un problema contable.
 *
 * Sólo se factura una cotización `final`: una preventa no es una venta. La
 * comprobación es de UX; quien manda es la RLS de `quote_invoices`.
 */
export async function issueInvoice(
  quoteId: string,
  input: IssueInvoiceInput,
): Promise<IssueInvoiceResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const name = input.customer_name.trim()
  if (!name) {
    return { error: 'La factura necesita el nombre del cliente.' }
  }
  if (!(input.amount_usd >= 0)) {
    return { error: 'El monto de la factura no puede ser negativo.' }
  }

  const { data: quote, error: quoteErr } = await supabase
    .from('quotes')
    .select('id, kind')
    .eq('id', quoteId)
    .maybeSingle()
  if (quoteErr) {
    return { error: quoteErr.message }
  }
  if (!quote) {
    return { error: 'Cotización no encontrada.' }
  }
  if (quote.kind !== 'final') {
    return {
      error:
        'Sólo se puede facturar una cotización final. Convertila a final antes de emitir la factura.',
    }
  }

  const series = (input.series ?? 'A').trim() || 'A'

  const { data: number, error: numErr } = await supabase.rpc(
    'next_invoice_number',
    { p_series: series },
  )
  if (numErr || number == null) {
    return { error: numErr?.message ?? 'No se pudo asignar el número.' }
  }

  const { data, error } = await supabase
    .from('quote_invoices')
    .insert({
      quote_id: quoteId,
      series,
      number,
      customer_name: name,
      amount_usd: input.amount_usd,
      created_by: user.id,
      ...(input.customer_tax_id
        ? { customer_tax_id: input.customer_tax_id }
        : {}),
      ...(input.amount_bob != null ? { amount_bob: input.amount_bob } : {}),
      ...(input.exchange_rate != null
        ? { exchange_rate: input.exchange_rate }
        : {}),
      ...(input.issued_at ? { issued_at: input.issued_at } : {}),
      ...(input.notes ? { notes: input.notes } : {}),
    })
    .select('id')
    .single()

  if (error) {
    return { error: error.message }
  }

  revalidatePath('/cotizaciones')
  return { id: data.id, number, series }
}

/**
 * Anula una factura. NO la borra: una factura emitida conserva su número para
 * siempre, marcada como anulada — por eso la tabla no tiene policy de DELETE.
 * El CHECK `quote_invoices_void_chk` exige que el motivo venga junto con la
 * fecha y el actor.
 */
export async function voidInvoice(invoiceId: string, reason: string) {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const motivo = reason.trim()
  if (!motivo) {
    return { error: 'Anular una factura necesita un motivo.' }
  }

  // Igual que en updateQuote: la policy de UPDATE es sólo admin/owner, así que
  // un asesor produce cero filas SIN error. Sin comprobar la fila devuelta,
  // veríamos "Anulada" sin que se hubiera anulado nada.
  const { data, error } = await supabase
    .from('quote_invoices')
    .update({
      voided_at: new Date().toISOString(),
      voided_by: user.id,
      void_reason: motivo,
    })
    .eq('id', invoiceId)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No tenés permiso para anular facturas.' }
  }

  revalidatePath('/cotizaciones')
  return { ok: true }
}
