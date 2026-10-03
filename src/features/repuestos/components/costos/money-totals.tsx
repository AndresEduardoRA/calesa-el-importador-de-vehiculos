import {
  approxTotalUsd,
  currenciesOf,
  describeRate,
  formatAmount,
  type MoneyByCurrency,
  type PartsExchangeRate,
} from '../../lib/money'

/**
 * Los totales de una lista, **uno por moneda** («USD 100,00 · BOB 50,00»): nunca
 * se suman monedas distintas. Si hay dos monedas y la app tiene un tipo de cambio,
 * aparte y debajo va un total convertido a dólares, **marcado como aproximado y
 * con la tasa que se usó**; sin tipo de cambio no se inventa uno.
 *
 * Presentacional, sin estado.
 */
export function MoneyTotals({
  totals,
  rate,
  emptyText = 'Sin montos',
}: {
  totals: MoneyByCurrency
  rate: PartsExchangeRate | null
  /** Qué se dice cuando no hay ningún monto cargado. */
  emptyText?: string
}) {
  const currencies = currenciesOf(totals)
  const approx = approxTotalUsd(totals, rate?.rate)

  if (currencies.length === 0) {
    return <span className="text-(--color-ink-faint)">{emptyText}</span>
  }

  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <span className="tabular flex flex-wrap justify-end gap-x-3 font-semibold">
        {currencies.map((c) => (
          <span key={c} data-total-currency={c}>
            {formatAmount(totals[c] ?? 0, c)}
          </span>
        ))}
      </span>
      {approx != null && rate && (
        <span
          data-approx-total
          className="tabular text-[11.5px] font-normal text-(--color-ink-soft)"
        >
          ≈ {formatAmount(approx, 'USD')} en total ({describeRate(rate)})
        </span>
      )}
    </span>
  )
}
