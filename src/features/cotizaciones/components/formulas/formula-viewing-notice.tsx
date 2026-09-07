import { AlertTriangle } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { diffFormulaParams } from '@/features/cotizaciones/lib/formula-diff'
import { fmtCellPercent } from '@/features/cotizaciones/lib/formula-cell-format'
import {
  findFormulaParamRow,
  type FormulaRowFormat,
} from '@/features/configuracion/lib/quote-formula-rows'
import { STATUS_LABEL } from './formula-history-status'
import type { FormulaVersionHistoryRow } from '@/features/cotizaciones/queries/formula-versions'
import type { ImportSource } from '@/types/database'

function fmtParamValue(value: number | undefined, format: FormulaRowFormat) {
  if (value == null) {
    return '—'
  }
  if (format === 'pct') {
    return fmtCellPercent(value)
  }
  if (format === 'usd') {
    return fmtUsd(value)
  }
  return value.toFixed(2)
}

/**
 * Aviso simétrico a `FormulaDraftNotice`, para cuando lo que se está mirando
 * NO es el borrador ni la publicada — una archivada. `formulas-admin.tsx`
 * nunca renderiza los dos a la vez: uno es para el modo edición (borrador
 * vs. publicada), éste es para el modo lectura (versión elegida en el
 * historial vs. publicada).
 *
 * Se calla igual que su par cuando no hay nada que contrastar: sin
 * publicada, mirando la publicada misma, o params idénticos.
 */
export function FormulaViewingNotice({
  source,
  viewedRow,
  publishedRow,
}: {
  source: ImportSource
  viewedRow: FormulaVersionHistoryRow
  publishedRow: FormulaVersionHistoryRow | null
}) {
  if (!publishedRow || viewedRow.id === publishedRow.id) {
    return null
  }

  const diff = diffFormulaParams(publishedRow.params, viewedRow.params).filter(
    (d) => d.changed,
  )
  if (diff.length === 0) {
    return null
  }

  const viewedLabel =
    viewedRow.version != null
      ? `v${viewedRow.version}`
      : STATUS_LABEL[viewedRow.status]

  return (
    <div
      className="flex items-start gap-2.5 rounded-lg border border-(--color-amber) px-3 py-2.5 text-sm"
      style={{
        background:
          'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
      }}
    >
      <AlertTriangle
        size={16}
        className="mt-0.5 shrink-0 text-(--viz-status-warn)"
      />
      <div className="space-y-1.5">
        <p className="font-medium text-(--viz-status-warn)">
          Estás viendo la {viewedLabel} ({STATUS_LABEL[viewedRow.status]}) — el
          cotizador real usa la v{publishedRow.version} publicada y calcula
          distinto en{' '}
          {diff.length === 1 ? '1 parámetro' : `${diff.length} parámetros`}.
        </p>
        <ul className="space-y-0.5 text-xs text-(--color-ink-soft)">
          {diff.map((d) => {
            const row = findFormulaParamRow(source, d.key)
            const format = row?.format ?? 'raw'
            return (
              <li key={d.key}>
                <span className="font-mono">{d.key}</span>
                {row && (
                  <span className="text-(--color-ink-faint)">
                    {' '}
                    ({row.label})
                  </span>
                )}
                {': publicada '}
                <strong>{fmtParamValue(d.before, format)}</strong>
                {` · ${viewedLabel} `}
                <strong>{fmtParamValue(d.after, format)}</strong>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
