import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import type { QuoteComputed } from '../../types'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  usdEquivalentAtRate,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'

export function QuoteTotalCard({
  computed,
  warranty,
  participationGuaranteePercent,
  exchangeMode = 'both',
  customsDollar = 0,
  exchangeLabels = FALLBACK_QUOTE_EXCHANGE_LABELS,
  showBob = true,
}: {
  computed: QuoteComputed
  warranty: boolean
  participationGuaranteePercent?: number
  exchangeMode?: ExchangeMode
  customsDollar?: number
  exchangeLabels?: QuoteExchangeLabels
  showBob?: boolean
}) {
  const live = useLive()
  const pct =
    participationGuaranteePercent !== undefined
      ? `${(participationGuaranteePercent * 100).toFixed(0)}%`
      : '15%'

  const showOfficial = exchangeMode === 'official' || exchangeMode === 'both'
  const showBlue =
    exchangeMode === 'blue' ||
    exchangeMode === 'both' ||
    exchangeMode === 'unified'
  const showCustoms = exchangeMode === 'customs'
  const customsTotal = usdEquivalentAtRate(
    computed.computed_total_bob,
    customsDollar,
  )

  return (
    <div className="card bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          {showOfficial && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {exchangeMode === 'both' ? 'Total USD (oficial)' : 'Total USD'}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {fmtUsd(computed.computed_total_usd, live)}
              </p>
            </div>
          )}
          {showBlue && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {exchangeMode === 'both' ? 'Total USD (paralelo)' : 'Total USD'}
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {fmtUsd(computed.computed_total_usd_blue, live)}
              </p>
            </div>
          )}
          {showCustoms && (
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Total USD ({exchangeLabels.customs.toLowerCase()})
              </p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {fmtUsd(customsTotal, live)}
              </p>
            </div>
          )}
        </div>

        {showBob && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {live ? 'Aprox.' : 'Aprox. Bs'}
            </p>
            <p className="mt-1 text-lg font-medium tabular-nums">
              {fmtBob(computed.computed_total_bob, live)}
            </p>
          </div>
        )}
      </div>

      {warranty && computed.computed_participation_guarantee > 0 && (
        <div className="mt-3 flex items-center justify-between rounded-md bg-amber-50 px-2.5 py-1.5 text-xs dark:bg-amber-900/20">
          <span className="text-amber-700">Garantía ({pct})</span>
          <span className="font-medium tabular-nums text-amber-800">
            {fmtUsd(computed.computed_participation_guarantee, live)}
          </span>
        </div>
      )}
    </div>
  )
}
