'use client'

import { fmtBob, fmtUsd } from '@/lib/utils'
import { useLive } from '@/features/live/components/live-provider'

/**
 * Resumen de totales del cotizador (USD + Bs aproximado).
 *
 * Nació como `ChinaTotalCard` dentro de `china/`, pero nunca tuvo nada de
 * China: se movió acá al necesitarlo también el wizard Oficina, en vez de
 * dejar un tercer casi-duplicado. Compartido entre subdominios de la feature
 * ⇒ vive en `cotizaciones/components/`.
 */
export function QuoteTotalSummaryCard({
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
