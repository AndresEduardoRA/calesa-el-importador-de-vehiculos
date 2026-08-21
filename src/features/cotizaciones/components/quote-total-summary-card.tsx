'use client'

import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'

export function ChinaTotalCard({
  totalUsd,
  totalBob,
  showBob = true,
}: {
  totalUsd: number
  totalBob: number
  showBob?: boolean
}) {
  const live = useLive()
  return (
    <div className="card bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total USD
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {fmtUsd(totalUsd, live)}
          </p>
        </div>
        {showBob && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {live ? 'Aprox.' : 'Aprox. Bs'}
            </p>
            <p className="mt-1 text-lg font-medium tabular-nums">
              {fmtBob(totalBob, live)}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
