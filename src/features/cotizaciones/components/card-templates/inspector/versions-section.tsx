'use client'

import { Download, Eye, History, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, EmptyState } from '@/components/ui/ui'
import { fmtDateTime } from '@/lib/dates'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import {
  STATUS_BADGE,
  STATUS_LABEL,
} from '@/features/cotizaciones/components/formulas/formula-history-status'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'

/**
 * Resumen › Versiones (§4.c): publicada, borrador y archivadas, con «Ver»,
 * «Cargar en el borrador» y «Descartar borrador» — las tres acciones de
 * siempre, mudadas del historial que vivía debajo de los ocho paneles
 * (`card-template-history-list.tsx`, commit 6 de §14). El «qué cambió» de
 * cada fila se calcula contra su predecesora CRONOLÓGICA (versión N-1 de
 * este origen), no contra `sourceVersion` (que sólo etiqueta un revert) —
 * mismo criterio que la fórmula.
 */
export function VersionsSection({
  rows,
  selectedId,
  isEditingSelected,
  busy,
  onSelect,
  onLoadIntoDraft,
  onDiscardDraft,
}: {
  rows: CardTemplateVersionHistoryRow[]
  selectedId: string | null
  isEditingSelected: boolean
  busy: boolean
  onSelect: (row: CardTemplateVersionHistoryRow) => void
  onLoadIntoDraft: (row: CardTemplateVersionHistoryRow) => void
  onDiscardDraft: (row: CardTemplateVersionHistoryRow) => void
}) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<History size={28} />}
        title="Sin historial"
        description="Todavía no hay versiones para este origen."
      />
    )
  }

  const byVersion = new Map(
    rows.filter((r) => r.version != null).map((r) => [r.version, r]),
  )
  const publishedRow = rows.find((r) => r.status === 'published')

  return (
    <ol className="space-y-3">
      {rows.map((row) => {
        const previous =
          row.version != null
            ? (byVersion.get(row.version - 1) ?? null)
            : (publishedRow ?? null)
        const diffCount = previous
          ? diffCardDefinition(previous.definition, row.definition).length
          : 0
        const canLoadIntoDraft = row.status !== 'draft'
        const isRevertCopy =
          row.status !== 'draft' &&
          row.version != null &&
          row.sourceVersion != null &&
          row.sourceVersion !== row.version - 1
        const isSelected = row.id === selectedId

        return (
          <li key={row.id}>
            <Card
              className={cn(
                'space-y-2 p-4',
                isSelected && 'ring-2 ring-(--color-copper) ring-inset',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {row.version != null ? `v${row.version}` : 'Borrador'}
                </span>
                <span className={STATUS_BADGE[row.status]}>
                  {STATUS_LABEL[row.status]}
                </span>
                {isSelected && (
                  <span className="flex items-center gap-1 text-xs font-medium text-(--color-copper)">
                    <Eye size={12} />
                    {isEditingSelected ? 'Editando' : 'Viendo esta versión'}
                  </span>
                )}
                {isRevertCopy && (
                  <span className="text-xs text-(--color-ink-faint)">
                    (copia de la v{row.sourceVersion})
                  </span>
                )}
                {previous && (
                  <span className="text-xs text-(--color-ink-faint)">
                    {diffCount === 0
                      ? 'sin cambios de estructura'
                      : `${diffCount} campo${diffCount === 1 ? '' : 's'} distinto${diffCount === 1 ? '' : 's'} de la anterior`}
                  </span>
                )}
                <span className="ml-auto text-xs text-(--color-ink-faint)">
                  {row.status === 'draft'
                    ? `Creado ${fmtDateTime(row.createdAt)} por ${row.createdBy?.fullName ?? 'Alguien'}`
                    : `${fmtDateTime(row.publishedAt)} por ${row.publishedBy?.fullName ?? 'Alguien'}`}
                </span>
              </div>

              {row.note && (
                <p className="text-sm text-(--color-ink-soft)">{row.note}</p>
              )}

              <div className="flex flex-wrap justify-end gap-2">
                {row.status === 'draft' && (
                  <button
                    type="button"
                    onClick={() => onDiscardDraft(row)}
                    disabled={busy}
                    className="btn btn-ghost btn-sm h-11 text-(--color-rust-ink) disabled:opacity-40 lg:h-auto"
                  >
                    <Trash2 size={13} /> Descartar borrador
                  </button>
                )}
                {!isSelected && (
                  <button
                    type="button"
                    onClick={() => onSelect(row)}
                    className="btn btn-ghost btn-sm h-11 lg:h-auto"
                  >
                    <Eye size={13} /> Ver esta versión
                  </button>
                )}
                {canLoadIntoDraft && (
                  <button
                    type="button"
                    onClick={() => onLoadIntoDraft(row)}
                    disabled={busy}
                    className="btn btn-ghost btn-sm h-11 disabled:opacity-40 lg:h-auto"
                  >
                    <Download size={13} /> Cargar en el borrador
                  </button>
                )}
              </div>
            </Card>
          </li>
        )
      })}
    </ol>
  )
}
