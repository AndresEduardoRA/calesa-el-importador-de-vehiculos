'use client'

import { SegmentedControl } from '@/components/ui/segmented-control'
import type { ExchangeMode } from '@/features/cotizaciones/types'

export type ImportSource = 'usa' | 'china'

const SOURCE_OPTIONS = [
  {
    value: 'usa',
    label: <span className="flex items-center gap-1.5">USA</span>,
  },
  {
    value: 'china',
    label: <span className="flex items-center gap-1.5">China</span>,
  },
] as const

const EXCHANGE_OPTIONS = [
  { value: 'official', label: 'Oficial' },
  { value: 'blue', label: 'Paralelo' },
] as const

/**
 * Controles de nivel superior de la cotización (viven arriba de la zona de
 * configuración): modo USA/China, tipo de cambio paralelo/oficial (solo USA;
 * China no tiene selector de tipo de cambio) y total en bolivianos. En modo
 * live los dos últimos se ocultan (la cotización va siempre en paralelo, sin
 * bolivianos).
 */
export function QuoteConfigHeader({
  source,
  onSourceChange,
  exchangeMode,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
  live,
}: {
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
  live: boolean
}) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm md:text-md font-semibold text-center">
        Configuración
      </h2>
      <hr />
      <div>
        <SegmentedControl
          ariaLabel="Modo de cotización"
          options={SOURCE_OPTIONS}
          value={source}
          onChange={(v) => onSourceChange(v as ImportSource)}
        />
      </div>

      {!live && source !== 'china' && (
        <div>
          <SegmentedControl
            ariaLabel="Tipo de cambio"
            options={EXCHANGE_OPTIONS}
            value={exchangeMode === 'both' ? 'blue' : exchangeMode}
            onChange={(v) => onExchangeModeChange(v as ExchangeMode)}
          />
        </div>
      )}

      {!live && (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-(--color-ink-soft) select-none">
          <input
            type="checkbox"
            checked={showBob}
            onChange={(e) => onShowBobChange(e.target.checked)}
          />
          Ver total Bs
        </label>
      )}
    </div>
  )
}
