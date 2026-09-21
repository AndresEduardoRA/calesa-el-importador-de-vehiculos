'use client'

import { useState } from 'react'
import { Settings2 } from 'lucide-react'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  exchangeModeOptions,
  IMPORT_SOURCE_LABEL,
} from '@/features/cotizaciones/constants'
import { useQuoteDefaults } from '@/features/cotizaciones/components/quote-defaults-provider'
import { QuoteModeDefaultModal } from '@/features/cotizaciones/components/quote-mode-default-modal'
import type { QuoteExchangeLabels } from '@/features/configuracion/lib/quote-settings'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { ImportSource } from '@/types/database'

// Reexportado desde acá porque es de donde lo importan ~20 archivos de la
// feature; la unión vive en `@/types/database` junto a `QuoteKind`.
export type { ImportSource }

const SOURCE_OPTIONS = [
  {
    value: 'usa',
    label: <span className="flex items-center gap-1.5">USA</span>,
  },
  {
    value: 'china',
    label: <span className="flex items-center gap-1.5">China</span>,
  },
  {
    value: 'office',
    label: <span className="flex items-center gap-1.5">Oficina</span>,
  },
] as const

/**
 * Controles de nivel superior de la cotización (encabezado de la zona
 * central): modo USA/China/Oficina, tipo de cambio (paralelo/oficial/ambos en
 * USA y Oficina; los cuatro modos también en China, vía
 * `exchangeModeOptions(source)`), total en bolivianos y visibilidad de los dos
 * campos de tipo de cambio. En modo live esos controles se ocultan (la
 * cotización va siempre en paralelo, sin bolivianos).
 */
export function QuoteConfigHeader({
  source,
  onSourceChange,
  exchangeMode,
  labels,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
  showExchangeRates,
  onShowExchangeRatesChange,
  live,
}: {
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  labels: QuoteExchangeLabels
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
  showExchangeRates: boolean
  onShowExchangeRatesChange: (v: boolean) => void
  live: boolean
}) {
  const { canEdit: canEditDefaults } = useQuoteDefaults()
  const [showModeDefault, setShowModeDefault] = useState(false)

  return (
    <div className="flex flex-wrap gap-4">
      <div>
        <SegmentedControl
          ariaLabel="Modo de cotización"
          options={SOURCE_OPTIONS}
          value={source}
          onChange={(v) => onSourceChange(v as ImportSource)}
        />
      </div>

      {/* En Oficina el selector es SOLO de presentación: cambia el TC y el Bs
          que se imprimen, nunca la columna `computed_total_bob` — ver
          `officeDisplayRate`. En China el selector ofrece los cuatro modos
          (`EXCHANGE_MODES_BY_SOURCE.china`) — "oficial"/"ambos" muestran un
          total derivado de `china_snapshot` (`chinaNominalTotalUsd`, no una
          columna) — y "unificado" además es real: coacciona el dólar oficial
          al paralelo antes de que llegue al motor, así que SÍ cambia
          `computed_total_bob` frente a los otros tres — ver
          `use-china-quote.ts`. */}
      {!live && (
        <div>
          <SegmentedControl
            ariaLabel="Tipo de cambio"
            options={exchangeModeOptions(source, labels)}
            value={exchangeMode}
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

      {!live && (
        <label className="flex cursor-pointer items-center gap-2 text-sm text-(--color-ink-soft) select-none">
          <input
            type="checkbox"
            checked={showExchangeRates}
            onChange={(e) => onShowExchangeRatesChange(e.target.checked)}
          />
          Ver tipos de cambio
        </label>
      )}

      {/* Editar los defaults del origen abierto (admin/owner). */}
      {!live && canEditDefaults && (
        <button
          type="button"
          onClick={() => setShowModeDefault(true)}
          title={`Editar la configuración por defecto de ${IMPORT_SOURCE_LABEL[source] ?? source}`}
          className="shrink-0 self-center rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
        >
          <Settings2 size={14} />
        </button>
      )}

      {canEditDefaults && (
        <QuoteModeDefaultModal
          open={showModeDefault}
          onClose={() => setShowModeDefault(false)}
          currentMode={exchangeMode}
          currentShowBob={showBob}
          currentShowExchangeRates={showExchangeRates}
          labels={labels}
          onApplyLocal={(mode, bob, exchangeRates) => {
            onExchangeModeChange(mode)
            onShowBobChange(bob)
            onShowExchangeRatesChange(exchangeRates)
          }}
        />
      )}
    </div>
  )
}
