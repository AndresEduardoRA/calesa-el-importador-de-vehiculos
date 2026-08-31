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
  /**
   * Segundo boliviano, al TC oficial — solo lo pasa el wizard Oficina en
   * modo 'both' (ver `officeDisplayRate`); China nunca lo pasa. `undefined`
   * = una sola fila de Bs, el render de siempre.
   */
  totalBobOfficial,
  showBob = true,
}: {
  totalUsd: number
  totalBob: number
  totalBobOfficial?: number | undefined
  showBob?: boolean
}) {
  const live = useLive()
  const hasOfficialBob = totalBobOfficial != null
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
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {hasOfficialBob
                ? `${live ? 'Aprox. (paralelo)' : 'Aprox. Bs (paralelo)'}`
                : live
                  ? 'Aprox.'
                  : 'Aprox. Bs'}
            </p>
            <p className="mt-1 text-lg font-medium tabular-nums">
              {fmtBob(totalBob, live)}
            </p>
            {hasOfficialBob && (
              <>
                <p className="mt-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                  {live ? 'Aprox. (oficial)' : 'Aprox. Bs (oficial)'}
                </p>
                <p className="mt-1 text-lg font-medium tabular-nums">
                  {fmtBob(totalBobOfficial, live)}
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
