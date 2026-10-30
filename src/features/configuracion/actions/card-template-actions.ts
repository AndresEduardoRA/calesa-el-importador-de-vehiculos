'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import { relativeTime } from '@/lib/dates'
import { validateCardDefinition } from '@/features/cotizaciones/lib/card-template-validate'
import { draftDigest } from '@/features/cotizaciones/lib/card-templates/draft-digest'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'
import { DEALER_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/dealer'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { Database, Json } from '@/types/database'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'

/** La huella del borrador con la que una pestaña abrió el editor (decisión 4,
 *  §7.c): el cliente la manda de vuelta al guardar/cargar/descartar para que
 *  la action pueda detectar si OTRA pestaña ya cambió el borrador entre
 *  medio — hoy la RPC pisa en silencio (actualiza "el" borrador que haya,
 *  sin comparar nada). `id: null` es "no había borrador cuando abrí esta
 *  pestaña"; `force: true` es "Guardar igual", pisar a propósito. */
export interface ExpectedDraft {
  id: string | null
  digest: string | null
  force?: boolean
}

const ORIGIN_LABEL: Record<CardTemplateSource, string> = {
  usa: 'USA',
  china: 'China',
  office: 'Oficina',
  dealer: 'Compra directa USA',
}

/**
 * Compara el borrador vigente de un origen contra la huella con la que una
 * pestaña abrió el editor. `undefined`/`force: true` no chequea nada — el
 * llamador no la pasó (código viejo o test) o el admin ya confirmó pisar.
 *
 * Nunca atómico (queda una ventana de milisegundos entre esta lectura y la
 * RPC): mismo criterio que el control de la publicada que ya existe más
 * abajo — decisión 4(a) del plan, a propósito para no tocar la RPC.
 */
async function checkExpectedDraft(
  supabase: SupabaseClient<Database>,
  source: CardTemplateSource,
  expectedDraft: ExpectedDraft | undefined,
): Promise<string | null> {
  if (!expectedDraft || expectedDraft.force) {
    return null
  }

  const { data: current, error } = await supabase
    .from('quote_card_template_versions')
    .select('id, definition, created_by, created_at')
    .eq('import_source', source)
    .eq('status', 'draft')
    .maybeSingle<{
      id: string
      definition: unknown
      created_by: string | null
      created_at: string
    }>()
  if (error) {
    return error.message
  }

  const currentId = current?.id ?? null
  const currentDigest = current ? await draftDigest(current.definition) : null
  if (
    currentId === expectedDraft.id &&
    currentDigest === expectedDraft.digest
  ) {
    return null
  }

  if (!current) {
    return `El borrador de ${ORIGIN_LABEL[source]} ya no existe: otra pestaña lo publicó o lo descartó. Recargá la página antes de guardar.`
  }

  let actorName = 'alguien'
  if (current.created_by) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', current.created_by)
      .maybeSingle<{ full_name: string }>()
    actorName = profile?.full_name ?? 'alguien'
  }
  return `El borrador de ${ORIGIN_LABEL[source]} cambió desde que abriste esta pestaña (guardado por ${actorName} ${relativeTime(current.created_at)}).`
}

// ── Escritura de quote_card_template_versions, desde
// /configuracion/cotizacion/plantillas — espejo mecánico de
// `formula-actions.ts` (docs/plantillas-cotizacion.md §6.1, §10 etapa 6). Las
// tres RPC (`quote_card_template_save_draft`/`_publish`/`_discard_draft`) son
// el candado real; estas actions son la capa que necesita el screen: gate
// `checkAdminOrOwner()` (Client Component, necesita `{error}` para el toast en
// vez de un redirect) + el mismo guard de concurrencia optimista que
// `saveFormulaDraft` (releer la publicada vigente ANTES de llamar a la RPC,
// porque acá también puede haber publicado alguien más mientras el admin
// tenía el editor abierto — no hay un "⚙ del cotizador" que lo haga solo,
// pero sí puede haber otro admin en otra pestaña).

const CARD_VARIABLES_BY_SOURCE: Record<CardTemplateSource, readonly string[]> =
  {
    china: Object.keys(CHINA_CARD_VARIABLES),
    usa: Object.keys(USA_CARD_VARIABLES),
    office: Object.keys(OFFICE_CARD_VARIABLES),
    dealer: Object.keys(DEALER_CARD_VARIABLES),
  }

function revalidateCardTemplates() {
  revalidatePath('/configuracion/cotizacion/plantillas')
  revalidatePath('/configuracion/cotizacion')
  revalidatePath('/configuracion')
}

function validateOrError(
  source: CardTemplateSource,
  definition: QuoteCardDefinition,
): string | null {
  const { errors } = validateCardDefinition(
    definition,
    CARD_VARIABLES_BY_SOURCE[source],
    source,
  )
  return errors.length > 0 ? errors.join(' · ') : null
}

/** Guarda (o sobreescribe) el borrador único de un origen. */
export async function saveCardTemplateDraft(
  source: CardTemplateSource,
  definition: QuoteCardDefinition,
  expectedPublishedId: string,
  label?: string,
  note?: string,
  expectedDraft?: ExpectedDraft,
): Promise<{ error: string } | { ok: true; draftId: string }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const invalid = validateOrError(source, definition)
  if (invalid) {
    return { error: invalid }
  }

  const supabase = await createClient()

  const { data: current, error: readError } = await supabase
    .from('quote_card_template_versions')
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
        'La plantilla publicada de este origen cambió desde que abriste este borrador (puede haber sido otro admin, en otra pestaña). Recargá la página antes de guardar.',
    }
  }

  const draftConflict = await checkExpectedDraft(
    supabase,
    source,
    expectedDraft,
  )
  if (draftConflict) {
    return { error: draftConflict }
  }

  const { data: draftId, error } = await supabase.rpc(
    'quote_card_template_save_draft',
    {
      p_source: source,
      p_definition: definition as unknown as Json,
      ...(label ? { p_label: label } : {}),
      ...(note ? { p_note: note } : {}),
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateCardTemplates()
  return { ok: true, draftId: draftId as string }
}

/** Publica un borrador. `expectedPublishedId` viaja tal cual a la RPC, que
 *  hace el chequeo optimista real; esta action sólo propaga su mensaje. */
export async function publishCardTemplateDraft(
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
  const { data, error } = await supabase.rpc('quote_card_template_publish', {
    p_draft_id: draftId,
    p_expected_published_id: expectedPublishedId,
    p_note: note,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCardTemplates()
  return { ok: true, version: data.version ?? 0 }
}

/**
 * Carga la definición de una versión vieja (o de la publicada) en el ÚNICO
 * borrador del origen — "volver atrás" del editor, igual que
 * `loadFormulaVersionIntoDraft`. Pasa `p_source_version_id` para que el
 * historial marque "(copia de la vM)" cuando este borrador se publique.
 */
export async function loadCardTemplateVersionIntoDraft(
  targetVersionId: string,
  expectedPublishedId: string,
  expectedDraft?: ExpectedDraft,
): Promise<{ error: string } | { ok: true; draftId: string }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { data: target, error: targetError } = await supabase
    .from('quote_card_template_versions')
    .select('id, import_source, definition')
    .eq('id', targetVersionId)
    .maybeSingle<{
      id: string
      import_source: CardTemplateSource
      definition: QuoteCardDefinition
    }>()
  if (targetError) {
    return { error: targetError.message }
  }
  if (!target) {
    return { error: 'La versión que querés cargar ya no existe.' }
  }

  const source = target.import_source
  const invalid = validateOrError(source, target.definition)
  if (invalid) {
    return { error: invalid }
  }

  const { data: current, error: readError } = await supabase
    .from('quote_card_template_versions')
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
        'La plantilla publicada de este origen cambió desde que abriste esta pantalla. Recargá la página antes de cargar otra versión en el borrador.',
    }
  }

  const draftConflict = await checkExpectedDraft(
    supabase,
    source,
    expectedDraft,
  )
  if (draftConflict) {
    return { error: draftConflict }
  }

  const { data: draftId, error } = await supabase.rpc(
    'quote_card_template_save_draft',
    {
      p_source: source,
      p_definition: target.definition as unknown as Json,
      p_source_version_id: target.id,
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateCardTemplates()
  return { ok: true, draftId: draftId as string }
}

/** Descarta el borrador único de un origen — el único borrado que se admite. */
export async function discardCardTemplateDraft(
  draftId: string,
  expectedPublishedId: string,
  expectedDraft?: ExpectedDraft,
): Promise<{ error: string } | { ok: true }> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  // El chequeo de huella necesita el origen del borrador — lo lee de la
  // misma fila que va a borrar. Si ya no es un borrador (otra pestaña lo
  // publicó o descartó primero), la RPC de abajo lo rechaza igual
  // ("Borrador no encontrado"), pero acá se puede dar el mensaje en
  // español de la decisión 4 antes de intentarlo.
  const { data: draftRow, error: readError } = await supabase
    .from('quote_card_template_versions')
    .select('import_source')
    .eq('id', draftId)
    .eq('status', 'draft')
    .maybeSingle<{ import_source: CardTemplateSource }>()
  if (readError) {
    return { error: readError.message }
  }
  if (draftRow) {
    const draftConflict = await checkExpectedDraft(
      supabase,
      draftRow.import_source,
      expectedDraft,
    )
    if (draftConflict) {
      return { error: draftConflict }
    }
  } else if (expectedDraft && !expectedDraft.force) {
    return {
      error:
        'Este borrador ya no existe: otra pestaña lo publicó o lo descartó. Recargá la página.',
    }
  }

  const { error } = await supabase.rpc('quote_card_template_discard_draft', {
    p_draft_id: draftId,
    p_expected_published_id: expectedPublishedId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateCardTemplates()
  return { ok: true }
}
