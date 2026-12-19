'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { validateFormulaParams } from '@/features/configuracion/lib/quote-formula'
import { recalculatePublicPricesAfterFormulaPublish } from '@/features/cotizaciones/public-price-actions'
import type { ImportSource } from '@/types/database'

// ── Escritura de quote_formula_versions, desde /cotizaciones/formulas ──────
//
// Las tres RPC (`quote_formula_save_draft` / `_publish` / `_revert`) ya
// existen y son el candado real: SECURITY DEFINER, admin/owner adentro,
// validan `params` contra el allowlist por origen. Estas actions son la capa
// que el screen necesita encima — mismo reparto que `depreciation-actions.ts`
// y `settings-actions.ts`: el gate es `checkAdminOrOwner()` y no
// `requireRole`, porque las llama un Client Component y necesita `{error}`
// para el toast en vez de un redirect.

function revalidateFormulas() {
  revalidatePath('/configuracion/cotizacion')
  revalidatePath('/configuracion')
  revalidatePath('/cotizaciones/nuevo')
}

/**
 * Guarda (o sobreescribe) el borrador único de un origen.
 *
 * GUARD PROPIO CONTRA EL ⚙ DEL COTIZADOR. `quote_formula_save_draft` hace
 * upsert sin ningún chequeo optimista: si el ⚙ de una celda del wizard
 * publica una versión de este origen mientras el admin tiene este editor
 * abierto, un `save_draft` sin guardas pisaría en silencio lo que el admin
 * estaba editando y lo publicaría con el `expected_published_id` viejo. La
 * RPC no se toca —no tiene ese parámetro—, así que el guard va acá: se relee
 * el publicado vigente y se compara contra `expectedPublishedId` (el que
 * estaba vigente cuando se abrió el editor) ANTES de llamar a la RPC.
 */
export async function saveFormulaDraft(
  source: ImportSource,
  params: Record<string, number>,
  expectedPublishedId: string,
  label?: string,
  note?: string,
): Promise<{ error: string } | { ok: true; draftId: string }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = validateFormulaParams(source, params)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()

  const { data: current, error: readError } = await supabase
    .from('quote_formula_versions')
    .select('id')
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<{ id: string }>()
  if (readError) {
    return { error: readError.message }
  }
  if (current?.id !== expectedPublishedId) {
    return {
      error:
        'La fórmula se publicó de nuevo desde que abriste este borrador (puede haber sido desde el ⚙ del cotizador). Recargá la página para ver la versión vigente antes de guardar.',
    }
  }

  const { data: draftId, error } = await supabase.rpc(
    'quote_formula_save_draft',
    {
      p_source: source,
      p_params: params,
      ...(label ? { p_label: label } : {}),
      ...(note ? { p_note: note } : {}),
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateFormulas()
  return { ok: true, draftId: draftId as string }
}

/**
 * Publica un borrador. `expectedPublishedId` viaja tal cual a
 * `p_expected_published_id`: el chequeo optimista real lo hace la RPC —esta
 * action sólo propaga su mensaje en español si la versión vigente cambió
 * desde que se abrió el borrador.
 */
export async function publishFormulaDraft(
  draftId: string,
  expectedPublishedId: string,
  note: string,
): Promise<{ error: string } | { ok: true; version: number }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  if (!note.trim()) {
    return { error: 'Hace falta una nota para publicar' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('quote_formula_publish', {
    p_draft_id: draftId,
    p_expected_published_id: expectedPublishedId,
    p_note: note,
  })
  if (error) {
    return { error: error.message }
  }

  // La RPC devuelve la fila completa ya publicada: `import_source` dice qué
  // origen recalcular, sin una segunda consulta. Ver
  // `public-price-actions.ts` — momento 1 de `docs/DECISIONES.md` › «Sitio público y portal».
  await recalculatePublicPricesAfterFormulaPublish(
    data.import_source as ImportSource,
  )

  revalidateFormulas()
  return { ok: true, version: data.version ?? 0 }
}

/**
 * Carga los params de una versión vieja (o de la publicada) en el ÚNICO
 * borrador del origen — reemplaza al viejo "revertir" (que publicaba una
 * copia directo, un solo prompt de motivo). El admin revisa/edita y publica
 * después con el flujo normal (`publishFormulaDraft`, que ya pide nota y
 * muestra antes/después).
 *
 * MISMO GUARD QUE `saveFormulaDraft`: se relee el publicado vigente del
 * origen y se compara contra `expectedPublishedId` ANTES de llamar a la RPC,
 * por el mismo motivo (el ⚙ del cotizador puede haber publicado mientras esta
 * pantalla estaba abierta).
 *
 * Pasa `p_source_version_id = targetVersionId` a la RPC — sin esto,
 * `quote_formula_save_draft` fijaría el `source_version_id` a la publicada
 * vigente (comportamiento normal de "abrir un borrador"), y el historial
 * dejaría de marcar "(copia de la vM)" cuando este borrador se publique
 * (`isRevertCopy` en `formula-history-list.tsx`, criterio
 * `sourceVersion !== version - 1`).
 */
export async function loadFormulaVersionIntoDraft(
  targetVersionId: string,
  expectedPublishedId: string,
): Promise<{ error: string } | { ok: true; draftId: string }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: target, error: targetError } = await supabase
    .from('quote_formula_versions')
    .select('id, import_source, params')
    .eq('id', targetVersionId)
    .maybeSingle<{
      id: string
      import_source: ImportSource
      params: Record<string, number>
    }>()
  if (targetError) {
    return { error: targetError.message }
  }
  if (!target) {
    return { error: 'La versión que querés cargar ya no existe.' }
  }

  const source = target.import_source
  const params = target.params ?? {}
  const invalid = validateFormulaParams(source, params)
  if (invalid) {
    return { error: invalid }
  }

  const { data: current, error: readError } = await supabase
    .from('quote_formula_versions')
    .select('id')
    .eq('import_source', source)
    .eq('status', 'published')
    .maybeSingle<{ id: string }>()
  if (readError) {
    return { error: readError.message }
  }
  if (current?.id !== expectedPublishedId) {
    return {
      error:
        'La fórmula se publicó de nuevo desde que abriste esta pantalla (puede haber sido desde el ⚙ del cotizador). Recargá la página antes de cargar otra versión en el borrador.',
    }
  }

  const { data: draftId, error } = await supabase.rpc(
    'quote_formula_save_draft',
    {
      p_source: source,
      p_params: params,
      p_source_version_id: target.id,
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateFormulas()
  return { ok: true, draftId: draftId as string }
}

/**
 * Descarta el borrador único de un origen — el único borrado que se
 * admite: un borrador nunca se publicó y
 * ninguna cotización lo referencia por `quotes.formula_version_id`.
 * Publicadas y archivadas no se tocan ni por asomo, ni siquiera acá.
 *
 * MISMO CANDADO QUE PUBLICAR: `expectedPublishedId` viaja tal cual a
 * `p_expected_published_id`; el chequeo optimista real lo hace la RPC
 * `quote_formula_discard_draft` (mismo patrón que `quote_formula_publish`).
 */
export async function discardFormulaDraft(
  draftId: string,
  expectedPublishedId: string,
): Promise<{ error: string } | { ok: true }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('quote_formula_discard_draft', {
    p_draft_id: draftId,
    p_expected_published_id: expectedPublishedId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFormulas()
  return { ok: true }
}
