import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import type {
  DealerComputed,
  DealerContainer,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/** «20 pies · 1 vehículo» / «40 pies · 2 vehículos»: lo que cabe en cada contenedor. */
export function dealerContainerVehiclesLabel(container: DealerContainer) {
  return container === 20 ? '20 pies · 1 vehículo' : '40 pies · 2 vehículos'
}

/**
 * Total del cotizador Compra dealer USA. Lee como el de USA
 * (`usa/components/quote/quote-total-card.tsx`), porque las columnas significan
 * lo mismo: la lectura «oficial» es la suma nominal y la «paralelo» es el total
 * en Bs expresado en dólar paralelo — el que lee el Excel, a dólar entero.
 */
export function DealerTotalCard({
  computed,
  exchangeMode,
  showBob,
  container,
}: {
  computed: DealerComputed
  exchangeMode: ExchangeMode
  showBob: boolean
  /** En la pareja hay dos tarjetas, una por contenedor, y cada una lo rotula. */
  container?: DealerContainer
}) {
  const live = useLive()
  const showOfficial = exchangeMode === 'official' || exchangeMode === 'both'
  const showBlue =
    exchangeMode === 'blue' ||
    exchangeMode === 'both' ||
    exchangeMode === 'unified'

  return (
    <div
      className="card bg-(--color-ink) p-5 text-(--color-paper)"
      data-testid="dealer-total-card"
      data-container={container}
    >
      {container !== undefined && (
        <p className="mb-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          {dealerContainerVehiclesLabel(container)}
        </p>
      )}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          {showBlue && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {exchangeMode === 'both' ? 'Total USD (paralelo)' : 'Total USD'}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {fmtUsd(computed.total_usd_blue, live)}
              </p>
            </div>
          )}
          {showOfficial && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {exchangeMode === 'both'
                  ? 'Total USD (suma nominal)'
                  : 'Total USD'}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {fmtUsd(computed.total_usd, live)}
              </p>
            </div>
          )}
        </div>

        {showBob && (
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {live ? 'Aprox.' : 'Aprox. Bs'}
            </p>
            <p className="mt-1 text-lg font-medium tabular-nums">
              {fmtBob(computed.total_bob, live)}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
