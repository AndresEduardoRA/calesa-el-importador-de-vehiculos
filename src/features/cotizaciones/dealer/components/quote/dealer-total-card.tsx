import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import type { DealerComputed } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import type { ExchangeMode } from '@/features/cotizaciones/types'

/**
 * Total del cotizador Compra directa USA. Lee como el de USA
 * (`usa/components/quote/quote-total-card.tsx`), porque las columnas significan
 * lo mismo: la lectura «oficial» es la suma nominal y la «paralelo» es el total
 * en Bs expresado en dólar paralelo — el que lee el Excel, a dólar entero.
 */
export function DealerTotalCard({
  computed,
  exchangeMode,
  showBob,
}: {
  computed: DealerComputed
  exchangeMode: ExchangeMode
  showBob: boolean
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
    >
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
