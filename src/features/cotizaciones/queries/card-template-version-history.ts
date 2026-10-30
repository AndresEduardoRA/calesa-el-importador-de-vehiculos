import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'

/**
 * Historial de `quote_card_template_versions`, espejo de
 * `getFormulaVersionHistory` (`queries/formula-versions.ts`) — mismo motivo
 * para la segunda query de actores (`created_by`/`published_by` sin FK a
 * `profiles`, ver esa función).
 *
 * A propósito en un archivo aparte de `card-template-versions.ts`: ESE
 * archivo NO es `server-only` (lo importa un hook de cliente,
 * `useResolvedCardTemplate`) — sumarle `createClient` de
 * `@/lib/supabase/server` rompería esa garantía. El historial sólo lo
 * necesita la pantalla de admin, que es servidor.
 */

export interface CardTemplateVersionActor {
  id: string
  fullName: string
}

export interface CardTemplateVersionHistoryRow {
  id: string
  source: CardTemplateSource
  version: number | null
  status: 'draft' | 'published' | 'archived'
  definition: QuoteCardDefinition
  label: string | null
  note: string | null
  sourceVersionId: string | null
  sourceVersion: number | null
  createdBy: CardTemplateVersionActor | null
  createdAt: string
  publishedBy: CardTemplateVersionActor | null
  publishedAt: string | null
  supersededAt: string | null
}

interface HistoryRaw {
  id: string
  import_source: string
  version: number | null
  status: string
  definition: unknown
  label: string | null
  note: string | null
  source_version_id: string | null
  created_by: string | null
  created_at: string
  published_by: string | null
  published_at: string | null
  superseded_at: string | null
}

export async function getCardTemplateVersionHistory(
  source: CardTemplateSource,
): Promise<CardTemplateVersionHistoryRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('quote_card_template_versions')
    .select(
      'id, import_source, version, status, definition, label, note, source_version_id, created_by, created_at, published_by, published_at, superseded_at',
    )
    .eq('import_source', source)
    .order('version', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false })
    .returns<HistoryRaw[]>()

  if (error) {
    console.error('getCardTemplateVersionHistory:', error.message)
    return []
  }
  const rows = data ?? []

  const versionById = new Map(rows.map((r) => [r.id, r.version]))

  const actorIds = new Set<string>()
  for (const r of rows) {
    if (r.created_by) {
      actorIds.add(r.created_by)
    }
    if (r.published_by) {
      actorIds.add(r.published_by)
    }
  }
  const actorById = new Map<string, string>()
  if (actorIds.size > 0) {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, full_name')
      .in('id', [...actorIds])
      .returns<{ id: string; full_name: string }[]>()
    for (const p of profiles ?? []) {
      actorById.set(p.id, p.full_name)
    }
  }
  const actor = (id: string | null): CardTemplateVersionActor | null =>
    id ? { id, fullName: actorById.get(id) ?? 'Usuario eliminado' } : null

  return rows.map((r) => ({
    id: r.id,
    source: r.import_source as CardTemplateSource,
    version: r.version,
    status: r.status as CardTemplateVersionHistoryRow['status'],
    definition: r.definition as QuoteCardDefinition,
    label: r.label,
    note: r.note,
    sourceVersionId: r.source_version_id,
    sourceVersion: r.source_version_id
      ? (versionById.get(r.source_version_id) ?? null)
      : null,
    createdBy: actor(r.created_by),
    createdAt: r.created_at,
    publishedBy: actor(r.published_by),
    publishedAt: r.published_at,
    supersededAt: r.superseded_at,
  }))
}
