'use client'

import { useState } from 'react'
import { Card } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import { SegmentedControl } from '@/components/ui/segmented-control'
import { QuoteTotalCard } from '@/features/cotizaciones/usa/components/quote/quote-total-card'
import { resolvePreviewControls } from '@/features/cotizaciones/lib/quote-client-preview'
import { exchangeModeOptions } from '@/features/cotizaciones/constants'
import { FALLBACK_QUOTE_EXCHANGE_LABELS } from '@/features/configuracion/lib/quote-settings'
import { FormulaExchangeLegend } from './formula-exchange-legend'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import type { ExchangeMode } from '@/features/cotizaciones/types'

export interface SpecialAccountPreviewState {
  enabled: boolean
  amount: number
  onEnabledChange: (v: boolean) => void
  onAmountChange: (v: number) => void
}

/**
 * "Cómo lo ve el cliente": la misma `QuoteTotalCard` del cotizador, usada tal
 * cual, con controles para simular los 5 modos de tipo de cambio y (solo
 * USA) la cuenta especial. Es sandbox puro — no guarda nada, vive al lado del
 * panel "Totales" de `FormulaGrid` y lee el mismo `computed` que ese panel ya
 * calculó (ver `resolvePreviewControls`/`chinaComputedForPreview` para la
 * adaptación de origen).
 */
export function FormulaClientPreview({
  source,
  computed,
  participationGuaranteePercent,
  specialAccount,
  readOnly,
  customsDollar,
}: {
  source: 'usa' | 'china'
  computed: QuoteComputed
  participationGuaranteePercent?: number
  specialAccount?: SpecialAccountPreviewState
  customsDollar: number
  /** Mirando una versión que no es el borrador: congela también los
   * controles sandbox (tipo de cambio, cuenta especial) — ver
   * `formula-grid.tsx`. */
  readOnly?: boolean
}) {
  const { exchangeMode: exchangeModeConfig } = resolvePreviewControls(source)
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode>(
    exchangeModeConfig.default,
  )

  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-(--color-pine) px-3 py-1.5 text-[11px] font-bold tracking-wide text-white uppercase">
        Vista previa · cliente
      </div>
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-center gap-3">
          {exchangeModeConfig.selectable && (
            <SegmentedControl
              ariaLabel="Tipo de cambio"
              size="sm"
              options={exchangeModeOptions(
                source,
                FALLBACK_QUOTE_EXCHANGE_LABELS,
              )}
              value={exchangeMode}
              onChange={(v) => setExchangeMode(v as ExchangeMode)}
              {...(readOnly != null ? { disabled: readOnly } : {})}
            />
          )}
          {specialAccount && (
            <Switch
              size="sm"
              checked={specialAccount.enabled}
              onChange={specialAccount.onEnabledChange}
              label="Cuenta especial USA"
              {...(readOnly != null ? { disabled: readOnly } : {})}
            />
          )}
        </div>

        {specialAccount?.enabled && (
          <label className="flex items-center gap-2 text-xs text-(--color-ink-soft)">
            Monto
            <input
              type="number"
              disabled={readOnly}
              className="input w-28 px-2 py-1 disabled:opacity-50"
              value={specialAccount.amount}
              onChange={(e) =>
                specialAccount.onAmountChange(Number(e.target.value))
              }
            />
          </label>
        )}

        <FormulaExchangeLegend
          source={source}
          computed={computed}
          exchangeMode={exchangeMode}
          customsDollar={customsDollar}
          {...(specialAccount
            ? { specialAccountEnabled: specialAccount.enabled }
            : {})}
        />

        <QuoteTotalCard
          computed={computed}
          warranty
          {...(participationGuaranteePercent !== undefined
            ? { participationGuaranteePercent }
            : {})}
          exchangeMode={exchangeMode}
          customsDollar={customsDollar}
          showBob
        />
      </div>
    </Card>
  )
}
