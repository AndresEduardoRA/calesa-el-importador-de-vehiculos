import { fmtUsd } from '@/lib/utils'
import {
  DEALER_PRICE_CONDITION_LABEL,
  dealerPriceOptions,
  type DealerPrices,
} from '@/features/catalogo/lib/dealer-prices'
import { fmtDealerPriceDate } from '@/features/catalogo/lib/dealer-vehicle-draft'

const SIZES = {
  /** La meta de la tarjeta del selector del cotizador. */
  xs: { price: 'text-xs font-medium', label: 'text-[10px]', date: 'text-xs' },
  /** La tarjeta de la lista de `/vehiculos?origen=dealer`. */
  sm: {
    price: 'text-base font-bold',
    label: 'text-[0.65rem] font-medium',
    date: 'text-[0.7rem]',
  },
  /** El detalle del drawer del cotizador. */
  md: {
    price: 'text-lg font-semibold',
    label: 'text-xs font-medium',
    date: 'text-sm',
  },
  /** El Resumen del drawer de la ficha. */
  lg: {
    price: 'text-2xl font-bold',
    label: 'text-xs font-medium',
    date: 'text-sm',
  },
} as const

/**
 * Los precios sugeridos de una ficha dealer con su única fecha (docs/catalogo-dealer.md,
 * D5): «Nuevo US$ X · Usado US$ Y · al dd/mm/aaaa», sólo el que haya, o «Sin precio
 * sugerido». Presentacional: lo usan la tarjeta y el Resumen de la ficha y el selector
 * del cotizador dealer. Raíz `<span>`: entra dentro de un `<p>`.
 */
export function DealerPriceSummary({
  vehicle,
  size = 'sm',
  showEmpty = true,
}: {
  vehicle: DealerPrices & { dealer_price_at: string | null }
  size?: keyof typeof SIZES
  /** `false` = sin precios no dibuja nada (la meta del selector). */
  showEmpty?: boolean
}) {
  const options = dealerPriceOptions(vehicle)
  const s = SIZES[size]
  if (options.length === 0) {
    return showEmpty ? (
      <span className="text-xs text-(--color-ink-faint)">
        Sin precio sugerido
      </span>
    ) : null
  }
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {options.map((o) => (
        <span
          key={o.condition}
          data-testid={`dealer-price-${o.condition}`}
          className="inline-flex items-baseline gap-1"
        >
          <span
            className={`${s.label} uppercase tracking-wide text-(--color-ink-soft)`}
          >
            {DEALER_PRICE_CONDITION_LABEL[o.condition]}
          </span>
          <span className={`tabular ${s.price} text-(--color-copper-ink)`}>
            {fmtUsd(o.price)}
          </span>
        </span>
      ))}
      {vehicle.dealer_price_at && (
        <span
          data-testid="dealer-price-at"
          className={`${s.date} font-normal text-(--color-ink-faint)`}
        >
          al {fmtDealerPriceDate(vehicle.dealer_price_at)}
        </span>
      )}
    </span>
  )
}
