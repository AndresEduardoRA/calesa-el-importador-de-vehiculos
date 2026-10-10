'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { assertFinalVehicleLink } from '@/features/cotizaciones/lib/quote-validation'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import { quoteUpdateMissReason } from '@/features/cotizaciones/queries/quote-update-miss'
import { getDeliveredQuoteForVehicleLink } from '@/features/cotizaciones/actions'
import {
  computeOfficeQuote,
  officeQuoteRow,
  type OfficeInputs,
  type OfficeLinks,
} from '@/features/cotizaciones/office/lib/build-quote-office'
import type { QuoteDetail } from '@/features/cotizaciones/types'

export type SaveOfficeQuoteResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

export async function saveOfficeQuote(
  inputs: OfficeInputs,
  links: OfficeLinks,
): Promise<SaveOfficeQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'office', links)
  if (invalid) {
    return { error: invalid }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'office',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  // Recalcula en el servidor (no confía en el cliente).
  const c = computeOfficeQuote(inputs)
  // La versión publicada de la plantilla al momento de guardar (§10 etapa 5).
  // No puede tumbar el guardado: si no se resuelve, viaja NULL y el fallback
  // de lectura (`resolveCardTemplate`, §6.3) la cubre igual con la v1.
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'office',
  )

  // Se pide el id de vuelta y se devuelve, en vez de `redirect()` acá dentro:
  // el wizard necesita decidir a dónde ir (y el modo edición va a otro lado).
  // Espeja lo que ya hacen `saveQuote` (USA) y `saveChinaQuote`.
  const { data: created, error } = await supabase
    .from('quotes')
    .insert({
      ...officeQuoteRow(inputs, c, links),
      created_by: user.id,
      card_template_version_id: cardTemplateVersionId,
    })
    .select('id')
    .single()

  if (error) {
    return { error: error.message }
  }
  if (!created) {
    return { error: 'No se pudo guardar la cotización.' }
  }

  revalidatePath('/cotizaciones')
  return { id: created.id }
}

export type UpdateOfficeQuoteResult =
  { ok: true; error?: undefined } | { ok?: undefined; error: string }

/**
 * Edita una cotización de oficina existente.
 *
 * Comparte `officeQuoteRow` con `saveOfficeQuote` a propósito: esa función
 * define el subconjunto EXACTO de columnas que una cotización de oficina
 * escribe, y dejar que el update arme su propia lista sería el camino directo a
 * que las dos se separen.
 */
export async function updateOfficeQuote(
  id: string,
  inputs: OfficeInputs,
  links: OfficeLinks,
): Promise<UpdateOfficeQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'office', links)
  if (invalid) {
    return { error: invalid }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'office',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  const c = computeOfficeQuote(inputs)
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'office',
  )

  // `.select()` + comprobar que volvió una fila NO es decorativo.
  //
  // La policy "quotes: editar" filtra por `created_by = auth.uid()`, así que un
  // asesor que no es el autor produce un UPDATE de CERO FILAS **y sin error**:
  // PostgREST no distingue "no tenías permiso" de "no había nada que cambiar".
  // Sin esta comprobación la action devolvería éxito y el usuario vería
  // "Guardado" sin que se hubiera guardado nada. Cero filas también es una
  // cotización que se fue a la papelera con su vehículo mientras el editor
  // estaba abierto: `quoteUpdateMissReason` distingue los dos casos.
  //
  // Ojo: el trigger `trg_quotes_enforce_final` cubre un caso DISTINTO — el
  // autor editando su propia cotización ya marcada como final. Ese sí llega
  // como excepción y cae en la rama `error`. Las dos defensas son necesarias.
  const { data, error } = await supabase
    .from('quotes')
    .update({
      ...officeQuoteRow(inputs, c, links),
      card_template_version_id: cardTemplateVersionId,
    })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) {
    return { error: error.message }
  }
  if (!data) {
    return { error: await quoteUpdateMissReason(supabase, id) }
  }

  revalidatePath('/cotizaciones')
  return { ok: true }
}

// ── Última cotización entregada de un vehículo de oficina ───────────────────
// "Entregada" = kind='final' AND status='active'. Avisa antes de cotizar de
// nuevo el mismo vehículo (mismo criterio que USA, ver `cotizaciones/actions.ts`).

export async function getDeliveredQuoteForOfficeVehicle(
  officeVehicleId: string,
): Promise<QuoteDetail | null> {
  return getDeliveredQuoteForVehicleLink(officeVehicleId, 'office_vehicle_id')
}
