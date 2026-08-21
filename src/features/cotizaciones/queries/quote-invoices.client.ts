import { createClient } from '@/lib/supabase/client'
import type { QuoteInvoice } from '@/types/database'

/** Un comprobante con los nombres de quien lo emitió y quien lo anuló. */
export interface QuoteInvoiceRow extends QuoteInvoice {
  issuer: { full_name: string | null } | null
  voider: { full_name: string | null } | null
}

/**
 * Comprobantes de venta emitidos para una cotización, del más nuevo al más
 * viejo.
 *
 * Fetch on-demand desde el drawer, igual que `quote-revisions.client.ts` y los
 * adjuntos: el drawer abre sin consultas porque `getQuotesList` ya trae el
 * `QuoteDetail`.
 *
 * Devuelve también los **anulados**: un comprobante anulado sigue existiendo
 * con su número —la tabla ni siquiera tiene policy de DELETE— y ocultarlo daría
 * la impresión de que el número se saltó.
 */
export async function fetchQuoteInvoices(
  quoteId: string,
): Promise<QuoteInvoiceRow[]> {
  const supabase = createClient()
  const { data } = await supabase
    .from('quote_invoices')
    .select(
      'id, quote_id, series, number, issued_at, customer_name, customer_tax_id, amount_usd, amount_bob, exchange_rate, notes, storage_path, url, voided_at, voided_by, void_reason, created_by, created_at, issuer:profiles!quote_invoices_created_by_fkey(full_name), voider:profiles!quote_invoices_voided_by_fkey(full_name)',
    )
    .eq('quote_id', quoteId)
    .order('number', { ascending: false })

  return (data ?? []) as unknown as QuoteInvoiceRow[]
}
