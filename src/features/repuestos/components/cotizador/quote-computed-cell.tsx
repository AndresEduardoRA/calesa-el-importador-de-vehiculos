import { formatMoney } from '../../lib/item-format'
import { COMPUTED_INNER, COMPUTED_TD } from './quote-grid'

/**
 * Un monto calculado de la fila (Costo × factor, Total, Total + recargo): dos decimales,
 * o un guion mientras falte algo. A la altura de las celdas editables de su fila.
 */
export function QuoteComputedCell({
  value,
  field,
}: {
  value: number | null
  /** El nombre de la columna (`data-field`), para quien la lee en un test. */
  field: string
}) {
  return (
    <td className={COMPUTED_TD} data-field={field}>
      <div className={COMPUTED_INNER}>
        {value == null ? (
          <span className="text-(--color-ink-faint)">—</span>
        ) : (
          formatMoney(value)
        )}
      </div>
    </td>
  )
}
