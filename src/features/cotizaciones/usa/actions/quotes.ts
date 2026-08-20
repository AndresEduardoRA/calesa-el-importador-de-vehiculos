'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import {
  computeQuote,
  quoteInsertRow,
  type QuoteInputs,
  type QuoteLinks,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import { assertFinalVehicleLink } from '@/features/cotizaciones/lib/quote-validation'
import type { QuoteDetail } from '@/features/cotizaciones/types'

// ── Save quote ──────────────────────────────────────────────────────────────

/**
 * Resultado de `saveQuote`. El id vuelve al cliente porque el wizard retiene
 * los adjuntos en memoria y los sube recién con la cotización ya creada.
 */
export type SaveQuoteResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

export async function saveQuote(
  inputs: QuoteInputs,
  links: QuoteLinks,
): Promise<SaveQuoteResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const computed = computeQuote(inputs)
  const row = quoteInsertRow(inputs, computed, user.id, links)

  // Se pide el id de vuelta y se devuelve al cliente: los archivos retenidos en
  // el wizard solo pueden subirse una vez que existe la fila
  // (`quote_attachments.quote_id` es FK NOT NULL). El wizard sube y navega.
  const { data: created, error } = await supabase
    .from('quotes')
    .insert(row)
    .select('id')
    .single()

  if (error) {
    return { error: error.message }
  }
  if (!created) {
    return { error: 'No se pudo guardar la cotización.' }
  }

  // if (links.vehicle_id) {
  //   const { error: vehicleError } = await supabase.rpc("update_vehicle_price", {
  //     p_vehicle_id: links.vehicle_id,
  //     p_price: computed.computed_total_usd_blue,
  //   });

  //   if (vehicleError) return { error: vehicleError.message };
  // }

  revalidatePath('/cotizaciones')
  return { id: created.id }
}

// ── Update quote ────────────────────────────────────────────────────────────

export type UpdateQuoteResult = { ok: true } | { ok?: undefined; error: string }

/**
 * Edita una cotización USA existente.
 *
 * Recalcula en el servidor con `computeQuote` y reutiliza `quoteInsertRow`, la
 * misma función que usa `saveQuote`, para que crear y editar no puedan escribir
 * conjuntos de columnas distintos. Se le quita `created_by`: el autor de una
 * cotización no cambia al editarla.
 */
export async function updateQuote(
  id: string,
  inputs: QuoteInputs,
  links: QuoteLinks,
): Promise<UpdateQuoteResult> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'usa', links)
  if (invalid) {
    return { error: invalid }
  }

  const computed = computeQuote(inputs)
  const { created_by: _createdBy, ...row } = quoteInsertRow(
    inputs,
    computed,
    user.id,
    links,
  )

  // `.select()` + comprobar que volvió una fila NO es decorativo.
  //
  // La policy "quotes: editar" filtra por `created_by = auth.uid()`, así que un
  // asesor que no es el autor produce un UPDATE de CERO FILAS **y sin error**:
  // PostgREST no distingue "no tenías permiso" de "no había nada que cambiar".
  // Sin esta comprobación la action devolvería éxito y el usuario vería
  // "Guardado" sin que se hubiera guardado nada.
  //
  // Ojo: el trigger `trg_quotes_enforce_final` cubre un caso DISTINTO — el
  // autor editando su propia cotización ya marcada como final. Ese sí llega
  // como excepción y cae en la rama `error`. Las dos defensas son necesarias.
  const { data, error } = await supabase
    .from('quotes')
    .update(row)
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: 'No tenés permiso para editar esta cotización.' }
  }

  revalidatePath('/cotizaciones')
  return { ok: true }
}

// ── Última cotización entregada de un vehículo ──────────────────────────────
// "Entregada" = kind='final' AND status='active'. Devuelve la más reciente para
// avisar/previsualizar antes de cotizar de nuevo el mismo vehículo (USA).

const DELIVERED_QUOTE_SELECT = [
  'id, created_at, created_by',
  'auction, fob_or_msrp, crane, transport, commission, documentation',
  'blue_dollar, official_dollar, fees_percent, transfer_percent',
  'computed_fees, computed_transfer_usa, computed_cif',
  'computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total',
  'computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue, computed_total_unified',
  'participation_guarantee, participation_guarantee_percent, show_participation_guarantee',
  'unified_dollar, favorites_count, reports_count, reported_by, reported_at, report_reason',
  'hybrid_export_cost, special_usa_account_enabled, special_usa_account, constants_snapshot',
  'import_source, china_snapshot, catalog_vehicle_id',
  'status, kind, reference_url, title',
  'invoice_number, invoice_url, invoice_amount_usd, invoice_date',
  'exchange_mode, show_bob',
  'vehicle:vehicles(id, name, lot, year, vin, image_url, image_url_2, image_url_3, image_url_4, image_url_5, source_url, auction_date, auction_end_at, yard_time_zone, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)',
  'lead:leads_safe(id, full_name)',
  'creator:profiles!quotes_created_by_fkey(handle, full_name)',
  'reporter:profiles!quotes_reported_by_fkey(full_name)',
].join(', ')

export async function getDeliveredQuoteForVehicle(
  vehicleId: string,
): Promise<QuoteDetail | null> {
  const clean = vehicleId.trim()
  if (!clean) {
    return null
  }
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quotes')
    .select(DELIVERED_QUOTE_SELECT)
    .eq('vehicle_id', clean)
    .eq('kind', 'final')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error || !data) {
    return null
  }
  return data as unknown as QuoteDetail
}
