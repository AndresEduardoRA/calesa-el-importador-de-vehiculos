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
import {
  visibleExchangeModesForSource,
  type QuoteExchangeLabels,
} from '@/features/configuracion/lib/quote-settings'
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
  {
    value: 'dealer',
    // En celular el rótulo completo no entra en el cuarto segmento (desbordaba
    // la página 15 px a 390 px de ancho): ahí va el corto.
    label: (
      <span className="flex items-center gap-1.5 text-center leading-tight">
        <span className="sm:hidden">Dealer USA</span>
        <span className="hidden whitespace-nowrap sm:inline">
          Compra dealer USA
        </span>
      </span>
    ),
  },
] as const satisfies readonly { value: ImportSource; label: React.ReactNode }[]

/** Sin versión publicada de su fórmula, Compra dealer USA se ve pero no se
 * elige (los otros tres orígenes siguen funcionando). */
const DEALER_UNAVAILABLE =
  'Falta publicar la fórmula de Compra dealer USA en Configuración → Cotización.'

/**
 * Controles de nivel superior de la cotización (encabezado de la zona
 * central): modo USA/China/Oficina/Compra dealer USA, tipo de cambio (los
 * cuatro modos en todos los orígenes, vía `exchangeModeOptions(source)`;
 * «unificado» es real en USA, Compra dealer y China) y total en bolivianos. Las opciones del
 * selector se filtran con la configuración de ese origen; los XCell de las
 * tasas siempre permanecen visibles. En modo live esos controles se ocultan
 * (la cotización va siempre en paralelo, sin bolivianos).
 */
export function QuoteConfigHeader({
  source,
  onSourceChange,
  exchangeMode,
  labels,
  onExchangeModeChange,
  showBob,
  onShowBobChange,
  live,
}: {
  source: ImportSource
  onSourceChange: (s: ImportSource) => void
  exchangeMode: ExchangeMode
  labels: QuoteExchangeLabels
  onExchangeModeChange: (m: ExchangeMode) => void
  showBob: boolean
  onShowBobChange: (v: boolean) => void
  live: boolean
}) {
  const { canEdit: canEditDefaults, settings, published } = useQuoteDefaults()
  const sourceOptions = SOURCE_OPTIONS.map((o) =>
    o.value === 'dealer' && published != null && published.dealer == null
      ? { ...o, disabled: true, title: DEALER_UNAVAILABLE }
      : o,
  )
  const [showModeDefault, setShowModeDefault] = useState(false)
  const configuredModes = settings
    ? new Set(visibleExchangeModesForSource(source, settings))
    : null
  const modeOptions = exchangeModeOptions(source, labels).filter(
    ({ value }) =>
      configuredModes === null ||
      configuredModes.has(value) ||
      value === exchangeMode,
  )

  return (
    <div className="flex flex-wrap gap-4">
      <div>
        <SegmentedControl
          ariaLabel="Modo de cotización"
          options={sourceOptions}
          value={source}
          onChange={(v) => onSourceChange(v as ImportSource)}
        />
      </div>

      {/* En Oficina el selector es SOLO de presentación: cambia el TC y el Bs
          que se imprimen, nunca la columna `computed_total_bob` — ver
          `officeDisplayRate`. En USA, Compra dealer y China "oficial",
          "paralelo" y "ambos" son presentación (en China "oficial"/"ambos"
          muestran un total derivado de `china_snapshot`,
          `chinaNominalTotalUsd`, no una columna), pero "unificado" es real:
          coacciona el dólar oficial al paralelo antes de que llegue al motor
          (`engineOfficialDollar`), así que SÍ cambia `computed_total_bob`
          frente a los otros tres y el total en dólares es la suma de las
          líneas. */}
      {!live && (
        <div>
          <SegmentedControl
            ariaLabel="Tipo de cambio"
            options={modeOptions}
            value={exchangeMode}
            onChange={(v) => onExchangeModeChange(v as ExchangeMode)}
          />
        </div>
      )}

      {/* «Ver total Bs» y el ⚙ van juntos: si no entran en la fila (con el
          cuarto origen pasa en 1280 px), bajan los dos y el ⚙ no queda solo. */}
      {!live && (
        <div className="flex items-center gap-4">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-(--color-ink-soft) select-none">
            <input
              type="checkbox"
              checked={showBob}
              onChange={(e) => onShowBobChange(e.target.checked)}
            />
            Ver total Bs
          </label>

          {/* Editar los defaults del origen abierto (admin/owner). */}
          {canEditDefaults && (
            <button
              type="button"
              onClick={() => setShowModeDefault(true)}
              title={`Editar la configuración por defecto de ${IMPORT_SOURCE_LABEL[source] ?? source}`}
              className="shrink-0 self-center rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400"
            >
              <Settings2 size={14} />
            </button>
          )}
        </div>
      )}

      {canEditDefaults && (
        <QuoteModeDefaultModal
          open={showModeDefault}
          onClose={() => setShowModeDefault(false)}
          currentMode={exchangeMode}
          currentShowBob={showBob}
          labels={labels}
          onApplyLocal={(mode, bob) => {
            onExchangeModeChange(mode)
            onShowBobChange(bob)
          }}
        />
      )}
    </div>
  )
}
