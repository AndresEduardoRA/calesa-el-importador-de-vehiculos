import { formatMoney } from '../../lib/item-format'

/** Un monto de logística o de caja en una cotización de sólo lectura, con la marca de «modificado». */
export function QuoteReadonlyAmount({
  value,
  modified,
}: {
  value: number | null
  modified: boolean
}) {
  return (
    <span className="font-mono tabular-nums">
      {value == null ? '—' : formatMoney(value)}
      {modified && (
        <span className="ml-1.5 font-sans text-[10.5px] text-(--color-copper-ink)">
          modificado
        </span>
      )}
    </span>
  )
}
