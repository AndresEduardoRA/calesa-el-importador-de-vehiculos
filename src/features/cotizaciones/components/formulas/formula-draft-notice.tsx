import { AlertTriangle } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { diffFormulaParams } from '@/features/cotizaciones/lib/formula-diff'
import { fmtCellPercent } from '@/features/cotizaciones/lib/formula-cell-format'
import {
  findFormulaParamRow,
  type FormulaRowFormat,
} from '@/features/configuracion/lib/quote-formula-rows'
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
 * Aviso "lo que ves acá no es lo que calcula el cotizador ahora mismo",
 * cuando el borrador de este origen difiere de la versión publicada. No
 * reemplaza el badge "N cambios sin publicar" de `formulas-admin.tsx` —ese es
 * sobre ediciones locales todavía sin guardar como borrador—, éste compara
 * dos versiones ya persistidas: borrador contra publicada.
 *
 * Se calla a propósito en los dos casos que serían ruido:
 * - sin borrador, o borrador idéntico a la publicada (nada que avisar).
 * - borrador sin ninguna publicada todavía (alta inicial de un origen: no es
 *   una divergencia, es que el cotizador todavía no tiene con qué calcular).
 *
 * Sin gate de permiso: quien ve `/configuracion/cotizacion` sin poder
 * publicar necesita entender esto igual que quien sí puede.
 */
export function FormulaDraftNotice({
  source,
  draftRow,
  publishedRow,
}: {
  source: ImportSource
  draftRow: FormulaVersionHistoryRow | null
  publishedRow: FormulaVersionHistoryRow | null
}) {
  if (!draftRow || !publishedRow) {
    return null
  }

  const diff = diffFormulaParams(publishedRow.params, draftRow.params).filter(
    (d) => d.changed,
  )
  if (diff.length === 0) {
    return null
  }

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
          El cotizador real usa la v{publishedRow.version} publicada — este
          borrador calcula distinto en{' '}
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
                {' · borrador '}
                <strong>{fmtParamValue(d.after, format)}</strong>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
