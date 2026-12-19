'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanConfigPartQuote } from '@/features/configuracion/queries/part-quote-config'
import {
  BRACKET_OVERLAP_FALLBACK,
  BRACKET_OVERLAP_HINT,
  validateBoxRate,
  validateBoxSize,
  validateBracket,
  validateQuoteSettings,
  type BoxRateInput,
  type BoxSizeInput,
  type BracketInput,
  type LocalRounding,
  type PartCurrency,
  type QuoteSettingsInput,
} from '@/features/configuracion/lib/part-quote-config'

/**
 * Escrituras de la sección **Repuestos** de `/configuracion/cotizacion` (B9 de
 * `docs/DECISIONES.md` › «Repuestos»). Son escrituras directas por RLS —no hay RPC—:
 * el candado de afuera es `parts.quote_config.write` (`denyUnlessCanConfigPartQuote`,
 * para fallar rápido y en castellano) y el de adentro son las políticas de las tres
 * tablas, que piden la misma clave y se aplican igual si alguien llama a la API.
 *
 * Qué NO hay: ninguna regla de negocio. Los CHECK de forma se repiten en
 * `lib/part-quote-config.ts` sólo para avisar antes de ir a la base; el solape de
 * tramos lo decide la base, y su mensaje (que nombra el tramo en conflicto) llega
 * tal cual a la pantalla.
 */

export interface PartQuoteConfigResult {
  ok?: boolean
  error?: string
}

interface DbError {
  code?: string | null
  message: string
  hint?: string | null
}

function revalidateCotizacion() {
  revalidatePath('/configuracion/cotizacion')
}

/**
 * El mensaje de un error de la base para la pantalla. El solape de tramos trae su
 * propio texto (el trigger nombra el tramo en conflicto); el EXCLUDE crudo —dos
 * altas simultáneas— se reemplaza por un aviso, porque «conflicting key value
 * violates exclusion constraint» no le dice nada a nadie.
 */
function describeDbError(error: DbError): string {
  if (error.code === '23P01') {
    return error.hint === BRACKET_OVERLAP_HINT
      ? error.message
      : BRACKET_OVERLAP_FALLBACK
  }
  if (error.code === '23505') {
    return error.message.includes('part_box_sizes')
      ? 'Ese tamaño de caja ya está en la lista, en esa moneda.'
      : 'Ese tipo de pieza ya tiene una caja en esa moneda: editá la que está.'
  }
  if (error.code === '42501') {
    return 'No tenés permiso para configurar el cotizador de repuestos.'
  }
  return error.message
}

/**
 * Una versión nueva de la configuración: se AGREGA una fila (nunca se edita la
 * anterior), así queda la historia de quién cambió qué. La vigente es la última.
 * `importFactor` es el multiplicador (1,15); `localSurchargePercent` viene en
 * porcentaje, como se escribe (4), y se guarda como razón (0,04); `localRounding`
 * es cómo se redondea el total de un local (`none` | `integer`).
 */
export async function savePartQuoteSettings(input: {
  importFactor: number
  localSurchargePercent: number
  localRounding: LocalRounding
}): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const settings: QuoteSettingsInput = {
    importFactor: input.importFactor,
    localSurcharge: Math.round(input.localSurchargePercent * 100) / 10000,
    localRounding: input.localRounding,
  }
  const invalid = validateQuoteSettings(settings)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('part_quote_settings').insert({
    import_factor: settings.importFactor,
    local_surcharge: settings.localSurcharge,
    local_rounding: settings.localRounding,
  })
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function createPartBracket(
  input: BracketInput,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const invalid = validateBracket(input)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('part_logistics_brackets').insert({
    min_cost: input.minCost,
    max_cost: input.maxCost,
    amount: input.amount,
    currency: input.currency,
    is_active: input.isActive,
  })
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

/** Un parche de UNA celda: lo que no viene no se toca. */
export interface BracketPatch {
  minCost?: number
  maxCost?: number
  amount?: number
  currency?: PartCurrency
  isActive?: boolean
}

export async function updatePartBracket(
  id: string,
  patch: BracketPatch,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  // El tramo entero se valida con el parche aplicado: `maxCost <= minCost` sólo se ve
  // mirando los dos. Se lee sólo para eso; la base vuelve a comprobar todo.
  const { data: current, error: readError } = await supabase
    .from('part_logistics_brackets')
    .select('min_cost, max_cost, amount, currency, is_active')
    .eq('id', id)
    .maybeSingle()
  if (readError) {
    return { error: describeDbError(readError) }
  }
  if (!current) {
    return { error: 'El tramo ya no existe. Recargá la tabla.' }
  }
  const next: BracketInput = {
    minCost: patch.minCost ?? Number(current.min_cost),
    maxCost: patch.maxCost ?? Number(current.max_cost),
    amount: patch.amount ?? Number(current.amount),
    currency: patch.currency ?? (current.currency as PartCurrency),
    isActive: patch.isActive ?? current.is_active,
  }
  const invalid = validateBracket(next)
  if (invalid) {
    return { error: invalid }
  }

  const { error } = await supabase
    .from('part_logistics_brackets')
    .update({
      ...(patch.minCost !== undefined ? { min_cost: patch.minCost } : {}),
      ...(patch.maxCost !== undefined ? { max_cost: patch.maxCost } : {}),
      ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
      ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
      ...(patch.isActive !== undefined ? { is_active: patch.isActive } : {}),
    })
    .eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function deletePartBracket(
  id: string,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('part_logistics_brackets')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function createPartBoxRate(
  input: BoxRateInput,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const invalid = validateBoxRate(input)
  if (invalid) {
    return { error: invalid }
  }
  const supabase = await createClient()
  const { error } = await supabase.from('part_type_box_rates').insert({
    part_type_id: input.partTypeId,
    amount: input.amount,
    currency: input.currency,
  })
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export interface BoxRatePatch {
  amount?: number
  currency?: PartCurrency
}

export async function updatePartBoxRate(
  id: string,
  patch: BoxRatePatch,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  if (
    patch.amount !== undefined &&
    (!Number.isFinite(patch.amount) || patch.amount < 0)
  ) {
    return {
      error:
        'El monto de la caja tiene que ser un número, y no puede ser negativo.',
    }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('part_type_box_rates')
    .update({
      ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
      ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
    })
    .eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function deletePartBoxRate(
  id: string,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('part_type_box_rates')
    .delete()
    .eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function createPartBoxSize(
  input: BoxSizeInput,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const invalid = validateBoxSize(input)
  if (invalid) {
    return { error: invalid }
  }
  const supabase = await createClient()
  const { error } = await supabase.from('part_box_sizes').insert({
    amount: input.amount,
    currency: input.currency,
    is_active: input.isActive,
  })
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export interface BoxSizePatch {
  amount?: number
  currency?: PartCurrency
  isActive?: boolean
}

export async function updatePartBoxSize(
  id: string,
  patch: BoxSizePatch,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  if (
    patch.amount !== undefined &&
    (!Number.isFinite(patch.amount) || patch.amount < 0)
  ) {
    return {
      error:
        'El tamaño de caja tiene que ser un número, y no puede ser negativo.',
    }
  }
  const supabase = await createClient()
  const { error } = await supabase
    .from('part_box_sizes')
    .update({
      ...(patch.amount !== undefined ? { amount: patch.amount } : {}),
      ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
      ...(patch.isActive !== undefined ? { is_active: patch.isActive } : {}),
    })
    .eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}

export async function deletePartBoxSize(
  id: string,
): Promise<PartQuoteConfigResult> {
  const denied = await denyUnlessCanConfigPartQuote()
  if (denied) {
    return { error: denied }
  }
  const supabase = await createClient()
  const { error } = await supabase.from('part_box_sizes').delete().eq('id', id)
  if (error) {
    return { error: describeDbError(error) }
  }
  revalidateCotizacion()
  return { ok: true }
}
