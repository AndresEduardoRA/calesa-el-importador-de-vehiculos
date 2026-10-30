'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import { quoteUpdateMissReason } from '@/features/cotizaciones/queries/quote-update-miss'
import {
  computeDealerQuote,
  dealerQuoteError,
  dealerQuoteRow,
  type DealerInputs,
  type DealerLinks,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'

export type SaveDealerQuoteResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

/**
 * Crea una Compra directa USA. Mismo orden que Oficina y China: sesión →
 * validación → versión de fórmula de ESTE origen → recálculo en el servidor
 * (no confía en el total del cliente) → insert.
 *
 * Siempre preventa: `DealerLinks` no tiene `kind` y `dealerQuoteRow` escribe
 * `'preliminary'`; la base lo exige igual (`quotes_dealer_preventa_chk`).
 * `card_template_version_id` es la plantilla `dealer` publicada hoy: el aspecto
 * de la tarjeta que se exporta queda fijo con la cotización (§6.3 de
 * docs/plantillas-cotizacion.md).
 */
export async function saveDealerQuote(
  inputs: DealerInputs,
  links: DealerLinks,
): Promise<SaveDealerQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = dealerQuoteError(inputs, links)
  if (invalid) {
    return { error: invalid }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'dealer',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  const c = computeDealerQuote(inputs)
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'dealer',
  )

  const { data: created, error } = await supabase
    .from('quotes')
    .insert({
      ...dealerQuoteRow(inputs, c, links),
      card_template_version_id: cardTemplateVersionId,
      created_by: user.id,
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

export type UpdateDealerQuoteResult =
  { ok: true; error?: undefined } | { ok?: undefined; error: string }

/**
 * Edita una Compra directa USA. Comparte `dealerQuoteRow` con el alta: es la
 * lista exacta de columnas que escribe este origen.
 *
 * El `.eq('import_source', 'dealer')` no es decorativo: sin él, un id de una
 * cotización USA convertiría esa fila en una compra directa. Y `.select()` +
 * `maybeSingle()` detecta el UPDATE de cero filas (no es el autor, o se fue a
 * la papelera) que PostgREST devuelve sin error — `quoteUpdateMissReason` dice
 * cuál de los dos.
 */
export async function updateDealerQuote(
  id: string,
  inputs: DealerInputs,
  links: DealerLinks,
): Promise<UpdateDealerQuoteResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const invalid = dealerQuoteError(inputs, links)
  if (invalid) {
    return { error: invalid }
  }

  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'dealer',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  const c = computeDealerQuote(inputs)
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'dealer',
  )

  const { data, error } = await supabase
    .from('quotes')
    .update({
      ...dealerQuoteRow(inputs, c, links),
      card_template_version_id: cardTemplateVersionId,
    })
    .eq('id', id)
    .eq('import_source', 'dealer')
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
