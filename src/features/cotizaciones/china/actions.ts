'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { assertFinalVehicleLink } from '@/features/cotizaciones/lib/quote-validation'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import { quoteUpdateMissReason } from '@/features/cotizaciones/queries/quote-update-miss'
import {
  chinaPolicyManualError,
  chinaPricesError,
  chinaQuoteRow,
  computeChinaQuote,
  type ChinaInputs,
  type ChinaLinks,
} from '@/features/cotizaciones/china/lib/build-quote-china'

export type SaveChinaQuoteResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

export async function saveChinaQuote(
  inputs: ChinaInputs,
  links: ChinaLinks,
): Promise<SaveChinaQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'china', links)
  if (invalid) {
    return { error: invalid }
  }

  const badPrices = chinaPricesError(inputs)
  if (badPrices) {
    return { error: badPrices }
  }

  const badPolicy = chinaPolicyManualError(inputs)
  if (badPolicy) {
    return { error: badPolicy }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'china',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  // Recalcula en el servidor (no confía en el cliente). Los coeficientes llegan
  // explícitos en `inputs`, así que no se resuelve ningún default acá: el
  // `formula_version_id` dice con cuál calculó el cliente y se persiste.
  const c = computeChinaQuote(inputs)
  // La versión publicada de la plantilla al momento de guardar (§10 etapa 5).
  // No puede tumbar el guardado: si no se resuelve, viaja NULL y el fallback
  // de lectura (`resolveCardTemplate`, §6.3) la cubre igual con la v1.
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'china',
  )

  // Se pide el id de vuelta y se devuelve, en vez de `redirect()` acá dentro:
  // el wizard necesita decidir a dónde ir (y el modo edición va a otro lado),
  // y un `redirect()` en la action obliga al cliente a filtrar el
  // NEXT_REDIRECT de sus `catch`. Espeja lo que ya hacía `saveQuote` (USA).
  const { data: created, error } = await supabase
    .from('quotes')
    .insert({
      ...chinaQuoteRow(inputs, c, links),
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

export type UpdateChinaQuoteResult =
  { ok: true; error?: undefined } | { ok?: undefined; error: string }

/**
 * Edita una cotización China existente.
 *
 * Comparte `chinaQuoteRow` con `saveChinaQuote` a propósito: esa función define
 * el subconjunto EXACTO de columnas que una cotización China escribe, y dejar
 * que el update arme su propia lista sería el camino directo a que las dos se
 * separen. Ver el comentario largo en `build-quote-china.ts` sobre por qué las
 * columnas `computed_tax_*` / `constants_snapshot` se quedan en `NULL`.
 */
export async function updateChinaQuote(
  id: string,
  inputs: ChinaInputs,
  links: ChinaLinks,
): Promise<UpdateChinaQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = assertFinalVehicleLink(links.kind, 'china', links)
  if (invalid) {
    return { error: invalid }
  }

  const badPrices = chinaPricesError(inputs)
  if (badPrices) {
    return { error: badPrices }
  }

  const badPolicy = chinaPolicyManualError(inputs)
  if (badPolicy) {
    return { error: badPolicy }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'china',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  const c = computeChinaQuote(inputs)
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'china',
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
      ...chinaQuoteRow(inputs, c, links),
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
