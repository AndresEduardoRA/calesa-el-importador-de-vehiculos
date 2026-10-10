'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import {
  computeQuote,
  quoteInsertRow,
  type QuoteInputs,
  type QuoteLinks,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import { assertFinalVehicleLink } from '@/features/cotizaciones/lib/quote-validation'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import { quoteUpdateMissReason } from '@/features/cotizaciones/queries/quote-update-miss'
import { getDeliveredQuoteForVehicleLink } from '@/features/cotizaciones/actions'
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
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const badVersion = await checkFormulaVersion(links.formula_version_id, 'usa')
  if (badVersion) {
    return { error: badVersion }
  }

  // Recalcula en el servidor (no confía en el cliente). Los 21 coeficientes
  // llegan explícitos dentro de `inputs`, así que este recálculo NO resuelve
  // defaults por su cuenta: publicar la versión N+1 mientras el asesor completa
  // el wizard no puede mover lo guardado respecto del preview. El
  // `formula_version_id` viaja para decir CON CUÁL se calculó, y se persiste.
  const computed = computeQuote(inputs)
  // La versión publicada de la plantilla al momento de guardar (§10 etapa 5).
  // No puede tumbar el guardado: si no se resuelve, viaja NULL y el fallback
  // de lectura (`resolveCardTemplate`, §6.3) la cubre igual con la v1.
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'usa',
  )
  const row = {
    ...quoteInsertRow(inputs, computed, user.id, links),
    card_template_version_id: cardTemplateVersionId,
  }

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

export type UpdateQuoteResult =
  { ok: true; error?: undefined } | { ok?: undefined; error: string }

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
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'usa', links)
  if (invalid) {
    return { error: invalid }
  }

  // Editando, `links.formula_version_id` es la versión de LA COTIZACIÓN (§4.2),
  // no la vigente: la manda el editor tal como la leyó, y acá se comprueba.
  const badVersion = await checkFormulaVersion(links.formula_version_id, 'usa')
  if (badVersion) {
    return { error: badVersion }
  }

  const computed = computeQuote(inputs)
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'usa',
  )
  const { created_by: _createdBy, ...row } = {
    ...quoteInsertRow(inputs, computed, user.id, links),
    card_template_version_id: cardTemplateVersionId,
  }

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
    .update(row)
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

// ── Última cotización entregada de un vehículo ──────────────────────────────
// "Entregada" = kind='final' AND status='active'. Devuelve la más reciente para
// avisar/previsualizar antes de cotizar de nuevo el mismo vehículo (USA).

export async function getDeliveredQuoteForVehicle(
  vehicleId: string,
): Promise<QuoteDetail | null> {
  return getDeliveredQuoteForVehicleLink(vehicleId, 'vehicle_id')
}
