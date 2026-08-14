import { fmtUsd } from '@/lib/utils'
import { tone } from './owner-margin-columns'

/**
 * El total del mes y las dos advertencias que lo acotan. Compartido por la
 * sección del panel y el detalle del drawer, por la misma razón que
 * `MARGIN_COLUMNS`: son la misma tabla vista con más o menos aire.
 */
export function OwnerMarginsSummary({
  label,
  totalMarginUsd,
  rowsWithoutPrice,
  truncated,
  shownRows,
}: {
  label: string
  totalMarginUsd: number
  rowsWithoutPrice: number
  truncated: boolean
  shownRows: number
}) {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2 rounded border border-(--color-line) px-4 py-3">
        <span className="text-sm text-(--color-ink-soft)">
          Ganancia de {label}
        </span>
        <span
          className={`tabular text-xl font-semibold ${tone(totalMarginUsd)}`}
        >
          {fmtUsd(totalMarginUsd)}
        </span>
      </div>

      {rowsWithoutPrice > 0 && (
        <p className="text-xs text-(--color-ink-faint)">
          {rowsWithoutPrice}{' '}
          {rowsWithoutPrice === 1
            ? 'venta queda fuera del total porque no tiene'
            : 'ventas quedan fuera del total porque no tienen'}{' '}
          precio cargado.
        </p>
      )}

      {truncated && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando las {shownRows} ventas más recientes del mes.
        </p>
      )}
    </>
  )
}
