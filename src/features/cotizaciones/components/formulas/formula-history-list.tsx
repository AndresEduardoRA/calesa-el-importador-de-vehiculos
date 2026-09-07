'use client'

import { ArrowRight, Download, Eye, History } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card, EmptyState } from '@/components/ui/ui'
import { fmtDateTime } from '@/lib/dates'
import {
  diffFormulaParams,
  type ParamDiffRow,
} from '@/features/cotizaciones/lib/formula-diff'
import { STATUS_BADGE, STATUS_LABEL } from './formula-history-status'
import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'

function fmtParamValue(v: number | undefined) {
  return v == null ? '—' : String(Math.round(v * 100000) / 100000)
}

function ChangedParams({ rows }: { rows: ParamDiffRow[] }) {
  const changed = rows.filter((r) => r.changed)
  if (changed.length === 0) {
    return (
      <p className="text-xs text-(--color-ink-faint)">
        Sin cambios en los params.
      </p>
    )
  }
  return (
    <ul className="space-y-1">
      {changed.map((r) => (
        <li key={r.key} className="flex items-center gap-2 text-xs">
          <span className="text-(--color-ink-faint)">{r.key}</span>
          <span className="font-mono tabular-nums text-(--color-ink-faint) line-through">
            {fmtParamValue(r.before)}
          </span>
          <ArrowRight size={11} className="text-(--color-ink-faint)" />
          <span className="font-mono font-medium tabular-nums">
            {fmtParamValue(r.after)}
          </span>
        </li>
      ))}
    </ul>
  )
}

/**
 * Historial completo de un origen: borrador, publicada, archivadas. Nada se
 * borra nunca. El «qué cambió» de cada fila se calcula contra su predecesora
 * CRONOLÓGICA (versión N-1 en este mismo origen) — no contra
 * `sourceVersionId`, que sólo sirve para la etiqueta «copia de la vM» de un
 * revert: revertir archiva la que estaba publicada en ese momento, que casi
 * siempre es una versión distinta de la que se está copiando.
 */
export function FormulaHistoryList({
  rows,
  selectedId,
  isEditingSelected,
  onSelect,
  onLoadIntoDraft,
}: {
  rows: FormulaVersionHistoryRow[]
  /** Id de la fila que la pantalla está mostrando ahora mismo (ver
   * `resolveViewedRow`): el resaltado y el botón "Ver esta versión" se basan
   * en esto, no hay estado de selección propio acá. */
  selectedId: string | null
  /** Si la fila resaltada es la que se está editando (modo borrador) en vez
   * de sólo mirando de solo lectura — cambia la etiqueta ("Editando" vs
   * "Viendo esta versión"). */
  isEditingSelected: boolean
  onSelect: (row: FormulaVersionHistoryRow) => void
  onLoadIntoDraft: (row: FormulaVersionHistoryRow) => void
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
        const diff = diffFormulaParams(previous?.params, row.params)
        // Se puede cargar cualquier fila que no sea el borrador mismo —
        // incluida la publicada actual, que es la forma de "resetear" un
        // borrador editado a los valores vigentes. Oficina queda afuera: no
        // tiene ningún parámetro versionable (OFFICE_FORMULA_KEYS vacío) y su
        // rama de la pantalla no renderiza grilla ni botones de
        // guardar/publicar, así que un borrador cargado ahí quedaría sin
        // ningún control para revisarlo o publicarlo.
        const canLoadIntoDraft =
          row.status !== 'draft' && row.source !== 'office'
        // `sourceVersionId` se setea SIEMPRE al abrir un borrador (apunta a
        // la publicada vigente en ese momento) y no sólo al revertir — así
        // que un publish normal casi siempre tiene sourceVersion === version
        // - 1, que es trivial y no vale la pena decir. Sólo cuando difiere
        // (revirtió a algo que NO es la versión inmediatamente anterior) es
        // señal real de un revert; ver docs/formulas-versionadas.md §6.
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
                {row.isAutoNote && (
                  <span
                    className="badge"
                    title="Publicada automáticamente por el ⚙ del cotizador, no desde esta pantalla"
                  >
                    ⚙ automático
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

              <details>
                <summary className="cursor-pointer select-none text-xs font-medium text-(--color-copper)">
                  Ver cambios
                </summary>
                <div className="mt-2">
                  <ChangedParams rows={diff} />
                </div>
              </details>

              <div className="flex justify-end gap-2">
                {!isSelected && (
                  <button
                    type="button"
                    onClick={() => onSelect(row)}
                    className="btn btn-ghost btn-sm"
                  >
                    <Eye size={13} /> Ver esta versión
                  </button>
                )}
                {canLoadIntoDraft && (
                  <button
                    type="button"
                    onClick={() => onLoadIntoDraft(row)}
                    className="btn btn-ghost btn-sm"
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
