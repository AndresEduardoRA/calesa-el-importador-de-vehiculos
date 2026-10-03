import {
  approxTotalUsd,
  describeRate,
  formatAmount,
  type MarginRow,
  type MoneyByCurrency,
  type PartsExchangeRate,
} from '../../lib/money'

const HEAD =
  'px-3 py-2 text-right text-[10.5px] font-medium tracking-[0.08em] uppercase'
const CELL = 'tabular px-3 py-2 text-right'

/**
 * El margen del proyecto, **una fila por moneda**: precio de los repuestos menos
 * compras (precios USD − compras USD; precios BOB − compras BOB), y lo cobrado al
 * cliente. Nunca resta monedas distintas.
 *
 * Los números salen de la base (`part_projects_margin`): la cuenta es una sola y
 * la fija el test de RLS. Un margen negativo se marca en rojo; el positivo no se
 * pinta (si todo es verde, el verde no dice nada).
 *
 * El total convertido —sólo con dos monedas y con tipo de cambio configurado— va
 * aparte, marcado como aproximado y con la tasa usada. Presentacional.
 */
export function MarginPanel({
  rows,
  rate,
}: {
  rows: readonly MarginRow[]
  rate: PartsExchangeRate | null
}) {
  if (rows.length === 0) {
    return (
      <p className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)">
        Todavía no hay precios, compras ni pagos en este proyecto: el margen
        aparece cuando haya alguno.
      </p>
    )
  }

  const margins: MoneyByCurrency = {}
  for (const r of rows) {
    margins[r.currency] = r.margin
  }
  const approx = approxTotalUsd(margins, rate?.rate)

  return (
    <div className="card min-w-0 overflow-x-auto p-0">
      <table
        aria-label="Margen por moneda"
        className="w-full border-collapse text-[13px]"
      >
        <thead>
          <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-(--color-ink-faint)">
            <th scope="col" className={`${HEAD} text-left`}>
              Moneda
            </th>
            <th scope="col" className={HEAD}>
              Precio de los repuestos
            </th>
            <th scope="col" className={HEAD}>
              Compras
            </th>
            <th scope="col" className={HEAD}>
              Margen
            </th>
            <th scope="col" className={HEAD}>
              Cobrado al cliente
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.currency}
              data-margin-row={r.currency}
              className="border-b border-(--color-line)/60 last:border-b-0"
            >
              <th scope="row" className="px-3 py-2 text-left font-semibold">
                {r.currency}
              </th>
              <td className={CELL}>{formatAmount(r.sales, r.currency)}</td>
              <td className={CELL}>{formatAmount(r.purchases, r.currency)}</td>
              <td
                data-margin-value
                className={`${CELL} font-semibold ${
                  r.margin < 0 ? 'text-(--color-rust-ink)' : ''
                }`}
              >
                {formatAmount(r.margin, r.currency)}
              </td>
              <td className={CELL}>{formatAmount(r.payments, r.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-(--color-line) bg-(--color-paper-soft) px-3 py-1.5 text-[11.5px] text-(--color-ink-soft)">
        <span>
          Margen = precio de los repuestos − compras, moneda por moneda: nunca
          se restan monedas distintas.
        </span>
        {approx != null && rate && (
          <span data-approx-total className="tabular">
            Margen total ≈ {formatAmount(approx, 'USD')} ({describeRate(rate)})
          </span>
        )}
      </p>
    </div>
  )
}
