'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { validateFormulaParams } from '@/features/configuracion/lib/quote-formula'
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

  revalidateFormulas()
  return { ok: true, version: data.version ?? 0 }
}

/**
 * Revierte a una versión anterior — publica una COPIA (§6 del diseño), nunca
 * reactiva la vieja.
 *
 * SIN GUARD OPTIMISTA PROPIO: a diferencia de `quote_formula_publish`,
 * `quote_formula_revert` no recibe ningún `expected_published_id` con el que
 * comparar (decisión tomada al planear esta pantalla: no se le agrega un
 * parámetro a la RPC). Si alguien publica una versión nueva en el instante
 * exacto entre que se abre la confirmación y se confirma, este revert la va a
 * archivar igual — es un hueco aceptado a propósito, no un olvido. La
 * mitigación es que la UI relee la versión vigente justo antes de mostrar la
 * confirmación, para acotar la ventana, no para cerrarla.
 */
export async function revertFormulaVersion(
  targetVersionId: string,
  note: string,
): Promise<{ error: string } | { ok: true; version: number }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  if (!note.trim()) {
    return { error: 'Hace falta una nota para revertir' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('quote_formula_revert', {
    p_target_version_id: targetVersionId,
    p_note: note,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFormulas()
  return { ok: true, version: data.version ?? 0 }
}
