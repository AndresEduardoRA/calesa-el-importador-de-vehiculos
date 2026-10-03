import type { QuoteSnapshot } from '../../quote/lib/quote-snapshot'
import {
  referenceAmount,
  referenceBoxRates,
  referenceBrackets,
} from '../../quote/lib/quote-reference'

const TH =
  'px-2 py-1.5 text-left text-[10.5px] font-medium tracking-[0.08em] uppercase text-(--color-ink-faint)'
const TD = 'px-2 py-1 text-[12.5px] text-(--color-ink)'
const NUM = 'text-right font-mono tabular-nums'

/**
 * La referencia de la planilla (las columnas I a Q), **sólo de lectura** y en la moneda de
 * la cotización: la tabla de tramos de logística, los tamaños de caja estándar y las cajas
 * por tipo de pieza. Sale de la **foto** de la cotización —lo único con lo que se calcula—,
 * no de la configuración viva: lo que se ve acá es exactamente lo que usa cada celda.
 */
export function QuoteReferenceTables({
  snapshot,
}: {
  snapshot: QuoteSnapshot
}) {
  const brackets = referenceBrackets(snapshot)
  const rates = referenceBoxRates(snapshot)

  return (
    <div className="space-y-4" data-quote-reference>
      <section aria-label="Logística por tramo de costo">
        <h3 className="m-0 mb-1 text-[12.5px] font-semibold">
          Logística por tramo de costo
        </h3>
        {brackets.length === 0 ? (
          <p className="m-0 text-[12px] text-(--color-ink-faint)">
            Sin tramos en {snapshot.currency}: la logística se escribe.
          </p>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-(--color-line)">
                <th className={TH}>Costo</th>
                <th className={`${TH} text-right`}>{snapshot.currency}</th>
              </tr>
            </thead>
            <tbody>
              {brackets.map((b) => (
                <tr key={b.label} className="border-b border-(--color-line)/60">
                  <td className={TD}>{b.label}</td>
                  <td className={`${TD} ${NUM}`}>
                    {referenceAmount(b.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="m-0 mt-1 text-[11px] text-(--color-ink-faint)">
          El límite superior es del tramo; el primero incluye el 0. Por encima
          del último, la logística se escribe.
        </p>
      </section>

      <section aria-label="Tamaños de caja estándar">
        <h3 className="m-0 mb-1 text-[12.5px] font-semibold">
          Tamaños de caja estándar
        </h3>
        {snapshot.boxSizes.length === 0 ? (
          <p className="m-0 text-[12px] text-(--color-ink-faint)">
            Sin tamaños en {snapshot.currency}.
          </p>
        ) : (
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {snapshot.boxSizes.map((size) => (
              <li
                key={size}
                className="rounded-md border border-(--color-line) bg-(--color-paper-soft) px-2 py-0.5 font-mono text-[12px] tabular-nums"
              >
                {referenceAmount(size)}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Cajas por tipo de pieza">
        <h3 className="m-0 mb-1 text-[12.5px] font-semibold">
          Cajas por tipo de pieza
        </h3>
        {rates.length === 0 ? (
          <p className="m-0 text-[12px] text-(--color-ink-faint)">
            Ningún tipo tiene caja en {snapshot.currency}: se elige un tamaño
            estándar.
          </p>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-(--color-line)">
                <th className={TH}>Tipo</th>
                <th className={`${TH} text-right`}>{snapshot.currency}</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr
                  key={r.partTypeId}
                  className="border-b border-(--color-line)/60"
                >
                  <td className={TD}>{r.partTypeName}</td>
                  <td className={`${TD} ${NUM}`}>
                    {referenceAmount(r.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
