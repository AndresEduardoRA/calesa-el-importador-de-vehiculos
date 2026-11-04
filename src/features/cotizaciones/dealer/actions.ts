'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { checkFormulaVersion } from '@/features/cotizaciones/queries/formula-versions'
import { getPublishedCardTemplateVersionId } from '@/features/cotizaciones/queries/card-template-versions'
import { quoteUpdateMissReason } from '@/features/cotizaciones/queries/quote-update-miss'
import { conflictFlag } from '@/lib/db-conflict'
import {
  computeDealerQuote,
  dealerPairError,
  dealerPairRows,
  dealerPairUpdateArgs,
  dealerQuoteError,
  dealerQuoteRow,
  normalizeDealerDestination,
  type DealerInputs,
  type DealerLinks,
  type DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'

export type SaveDealerQuoteResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

/**
 * Crea una Compra dealer USA. Mismo orden que Oficina y China: sesión →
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
 * Edita una Compra dealer USA. Comparte `dealerQuoteRow` con el alta: es la
 * lista exacta de columnas que escribe este origen.
 *
 * El `.eq('import_source', 'dealer')` no es decorativo: sin él, un id de una
 * cotización USA convertiría esa fila en una compra dealer. Y `.select()` +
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

export type SaveDealerQuotePairResult =
  { id: string; error?: undefined } | { id?: undefined; error: string }

/**
 * Crea la PAREJA 20/40 Tn de una Compra dealer USA: las dos o ninguna
 * (docs/dealer-pareja.md §2). Mismo orden que el alta suelta —sesión →
 * validación → versión de fórmula → recálculo en el servidor (no confía en los
 * totales del cliente)— pero la versión de fórmula y la plantilla publicada se
 * resuelven UNA vez para las dos filas, que salen iguales en todo lo compartido.
 *
 * Es UN `.insert([fila20, fila40])`: PostgREST lo manda como una sentencia en
 * una transacción, y el trigger diferido `quotes_check_dealer_pair` valida la
 * pareja al commit. Una RPC haría falta sólo para escribir dos filas distintas
 * Y comprobar una versión esperada: eso pasa al editar, no al crear.
 *
 * Devuelve el id de la de 20 Tn, elegido por `dealer_container` y no por el
 * orden del `RETURNING` (que Postgres no garantiza).
 */
export async function saveDealerQuotePair(
  pair: DealerPairInputs,
  links: DealerLinks,
  destination: string | null,
): Promise<SaveDealerQuotePairResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const dest = normalizeDealerDestination(destination)
  const invalid = dealerPairError(pair, links, dest)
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

  const rows = dealerPairRows(pair, links, {
    pairId: crypto.randomUUID(),
    destination: dest,
  })
  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'dealer',
  )

  const { data: created, error } = await supabase
    .from('quotes')
    .insert(
      ([rows[20], rows[40]] as const).map((row) => ({
        ...row,
        card_template_version_id: cardTemplateVersionId,
        created_by: user.id,
      })),
    )
    .select('id, dealer_container')

  if (error) {
    return { error: error.message }
  }
  const first = created?.find((r) => r.dealer_container === 20)
  if (!first || created?.length !== 2) {
    return { error: 'No se pudo guardar la cotización.' }
  }

  revalidatePath('/cotizaciones')
  return { id: first.id }
}

export type UpdateDealerQuotePairResult =
  | { ok: true; error?: undefined; conflict?: undefined }
  | { ok?: undefined; error: string; conflict?: true }

/**
 * Edita la pareja entera con control de concurrencia (§3.3). `expectedUpdatedAt`
 * es el `updated_at` que el editor leyó, **como string**: un `Date` de
 * JavaScript pierde los microsegundos y cada guardado volvería con 409.
 *
 * Una sola RPC (`update_dealer_quote_pair`): bloquea las dos filas, compara el
 * token y escribe todo en una sentencia. Como invocador, la política «quotes:
 * editar» (autor o admin/owner) es la que autoriza. Qué es cada error:
 *
 * - `PT409`: alguien guardó entretanto → `conflict: true`, la pantalla ofrece
 *   «Recargar». Se reconoce por código (`conflictFlag`), no por el mensaje.
 * - `42501`: sin permiso. Nunca se muestra como conflicto.
 * - cualquier otro: una lectura de existencia, sólo en este camino, distingue
 *   «la pareja ya no existe» de un error de otra clase.
 *
 * El camino de éxito revalida (`/cotizaciones`): el cliente no refresca.
 */
export async function updateDealerQuotePair(
  pairId: string,
  expectedUpdatedAt: string,
  pair: DealerPairInputs,
  links: DealerLinks,
  destination: string | null,
): Promise<UpdateDealerQuotePairResult> {
  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: 'No autenticado' }
  }

  const dest = normalizeDealerDestination(destination)
  const invalid = dealerPairError(pair, links, dest)
  if (invalid) {
    return { error: invalid }
  }

  // La fórmula de la propia cotización (`links.formula_version_id` es la del
  // editor): corregir un título no puede mover un total.
  const badVersion = await checkFormulaVersion(
    links.formula_version_id,
    'dealer',
  )
  if (badVersion) {
    return { error: badVersion }
  }

  const cardTemplateVersionId = await getPublishedCardTemplateVersionId(
    supabase,
    'dealer',
  )
  const { shared, perContainer } = dealerPairUpdateArgs(
    dealerPairRows(pair, links, { pairId, destination: dest }),
    { cardTemplateVersionId },
  )

  const { error } = await supabase.rpc('update_dealer_quote_pair', {
    p_pair_id: pairId,
    p_expected_updated_at: expectedUpdatedAt,
    p_shared: shared,
    p_per_container: perContainer,
  })

  if (error) {
    const conflict = conflictFlag(error)
    if (conflict.conflict) {
      return {
        error: 'Alguien guardó esta cotización mientras la editabas.',
        ...conflict,
      }
    }
    if (error.code === '42501') {
      return { error: 'No tenés permiso para editar esta cotización.' }
    }
    const { data: still } = await supabase
      .from('quotes')
      .select('id')
      .eq('dealer_pair_id', pairId)
      .limit(1)
      .maybeSingle()
    return {
      error: still ? error.message : 'La cotización ya no existe.',
    }
  }

  revalidatePath('/cotizaciones')
  return { ok: true }
}
