import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'
import type { QuoteComputed } from '../../types'
import type { ExchangeMode } from '@/features/cotizaciones/types'

export function QuoteTotalCard({
  computed,
  warranty,
  participationGuaranteePercent,
  exchangeMode = 'both',
  showBob = true,
}: {
  computed: QuoteComputed
  warranty: boolean
  participationGuaranteePercent?: number
  exchangeMode?: ExchangeMode
  showBob?: boolean
}) {
  const live = useLive()
  const pct =
    participationGuaranteePercent !== undefined
      ? `${(participationGuaranteePercent * 100).toFixed(0)}%`
      : '15%'

  const usd =
    exchangeMode === 'official'
      ? computed.computed_total_usd
      : computed.computed_total_usd_blue
  const usdLabel =
    exchangeMode === 'official'
      ? 'Total USD (oficial)'
      : exchangeMode === 'blue'
        ? 'Total USD (paralelo)'
        : 'Total USD'

  return (
    <div className="card bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {usdLabel}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {fmtUsd(usd, live)}
          </p>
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
