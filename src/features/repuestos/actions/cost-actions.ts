'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import {
  paymentField,
  purchaseField,
  type PaymentFieldKey,
  type PurchaseFieldKey,
} from '../lib/cost-fields'
import {
  coerceItemFieldValue,
  type FieldDef,
  type ItemFieldValue,
} from '../lib/item-fields'
import { denyUnlessCanWriteCosts } from '../queries/parts-permissions'
import type { ItemActionResult } from '../types'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type PurchaseInsert = Database['public']['Tables']['part_purchases']['Insert']
type PurchaseUpdate = Database['public']['Tables']['part_purchases']['Update']
type PaymentInsert =
  Database['public']['Tables']['part_project_payments']['Insert']
type PaymentUpdate =
  Database['public']['Tables']['part_project_payments']['Update']

function refresh() {
  revalidatePath('/repuestos/compras')
  revalidatePath('/repuestos/proyectos/[id]', 'page')
}

type Coerced =
  | { ok: true; columns: Record<string, ItemFieldValue> }
  | { ok: false; error: string }

/**
 * Valida un parche de varios campos con la definición de cada uno y lo deja
 * como `{ columna: valor }`. Un campo que no existe, un valor inválido o un
 * parche vacío dan un mensaje legible: lo que llega del cliente no se confía.
 */
function coercePatch<K extends string>(
  patch: Partial<Record<K, ItemFieldValue>>,
  lookup: (key: string) => (FieldDef & { key: K }) | null,
): Coerced {
  const columns: Record<string, ItemFieldValue> = {}
  const entries = Object.entries(patch) as [string, ItemFieldValue][]
  if (entries.length === 0) {
    return { ok: false, error: 'El cambio no es válido. Recargá la página.' }
  }
  for (const [key, value] of entries) {
    const def = lookup(key)
    if (!def) {
      return { ok: false, error: 'El cambio no es válido. Recargá la página.' }
    }
    const coerced = coerceItemFieldValue(def, value)
    if (!coerced.ok) {
      return { ok: false, error: coerced.error }
    }
    columns[def.column] = coerced.value
  }
  return { ok: true, columns }
}

/**
 * Registra una compra. Sólo hace falta qué se compró: la fecha de hoy (Bolivia),
 * cantidad 1 y moneda USD son los valores por defecto de la base, y el resto se
 * completa celda por celda en la hoja. Quién la registró lo sella la base.
 */
export async function createPartPurchase(input: {
  projectId: string
  description: string
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  const def = purchaseField('description')
  if (!def) {
    return { error: 'El campo no es válido.' }
  }
  const description = coerceItemFieldValue(def, input.description)
  if (!description.ok) {
    return { error: description.error }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_purchases')
    .insert({
      project_id: input.projectId,
      description: String(description.value),
    } satisfies PurchaseInsert)
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  refresh()
  return { ok: true, id: data.id }
}

/**
 * Guarda uno o varios campos de una compra en un solo `UPDATE` (editar la cantidad
 * o el costo unitario arrastra el total derivado: ver `totalAfterEdit`, que calcula
 * el cliente y acá se valida como cualquier otro valor). **Gana la última**; sólo
 * se tocan las columnas editadas.
 */
export async function updatePartPurchaseFields(input: {
  purchaseId: string
  patch: Partial<Record<PurchaseFieldKey, ItemFieldValue>>
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.purchaseId)) {
    return { error: 'El cambio no es válido. Recargá la página.' }
  }
  const coerced = coercePatch(input.patch, purchaseField)
  if (!coerced.ok) {
    return { error: coerced.error }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_purchases')
    .update(coerced.columns as PurchaseUpdate)
    .eq('id', input.purchaseId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se guardó: la compra ya no existe o no tenés permiso para editarla.',
    }
  }

  refresh()
  return { ok: true }
}

/** Borra una compra. Es plata registrada, así que la pantalla pide confirmar. */
export async function deletePartPurchase(
  purchaseId: string,
): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(purchaseId)) {
    return { error: 'La compra no es válida. Recargá la página.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_purchases')
    .delete()
    .eq('id', purchaseId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se borró: la compra ya no existe o no tenés permiso para borrarla.',
    }
  }
  refresh()
  return { ok: true }
}

/**
 * Registra un pago del cliente. A diferencia de una compra, un pago no tiene
 * sentido sin monto: se pide el monto (> 0) y la moneda; la fecha, si falta, es la
 * de hoy en Bolivia. Que exista al menos uno cumple el requisito
 * `project.client_paid` de un repuesto.
 */
export async function createPartPayment(input: {
  projectId: string
  /** `YYYY-MM-DD`; vacía o ausente = hoy en Bolivia (el default de la base). */
  paidOn?: string | null
  amount: number
  currency: string
  notes?: string | null
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.projectId)) {
    return { error: 'El proyecto no es válido. Recargá la página.' }
  }
  const hasDate = input.paidOn != null && input.paidOn.trim() !== ''
  const coerced = coercePatch<PaymentFieldKey>(
    {
      ...(hasDate ? { paidOn: input.paidOn ?? null } : {}),
      amount: input.amount,
      currency: input.currency,
      notes: input.notes ?? null,
    },
    paymentField,
  )
  if (!coerced.ok) {
    return { error: coerced.error }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_project_payments')
    .insert({
      project_id: input.projectId,
      ...coerced.columns,
    } as PaymentInsert)
    .select('id')
    .single()
  if (error) {
    return { error: error.message }
  }

  refresh()
  return { ok: true, id: data.id }
}

/** Guarda uno o varios campos de un pago. **Gana la última.** */
export async function updatePartPaymentFields(input: {
  paymentId: string
  patch: Partial<Record<PaymentFieldKey, ItemFieldValue>>
}): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(input.paymentId)) {
    return { error: 'El cambio no es válido. Recargá la página.' }
  }
  const coerced = coercePatch(input.patch, paymentField)
  if (!coerced.ok) {
    return { error: coerced.error }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_project_payments')
    .update(coerced.columns as PaymentUpdate)
    .eq('id', input.paymentId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se guardó: el pago ya no existe o no tenés permiso para editarlo.',
    }
  }

  refresh()
  return { ok: true }
}

/** Borra un pago. Si era el único, el proyecto deja de cumplir «el cliente pagó» para lo que entre después. */
export async function deletePartPayment(
  paymentId: string,
): Promise<ItemActionResult> {
  const denied = await denyUnlessCanWriteCosts()
  if (denied) {
    return { error: denied }
  }
  if (!UUID_RE.test(paymentId)) {
    return { error: 'El pago no es válido. Recargá la página.' }
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('part_project_payments')
    .delete()
    .eq('id', paymentId)
    .select('id')
  if (error) {
    return { error: error.message }
  }
  if (!data || data.length === 0) {
    return {
      error:
        'No se borró: el pago ya no existe o no tenés permiso para borrarlo.',
    }
  }
  refresh()
  return { ok: true }
}
