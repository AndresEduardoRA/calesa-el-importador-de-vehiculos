'use client'

import { useState } from 'react'
import {
  computeQuote,
  defaultInputs,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  defaultChinaInputs,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  FORMULA_BANDS_BY_SOURCE,
  FORMULA_ROWS_BY_SOURCE,
  defaultSampleUnit,
  findFormulaRow,
  type ComputedValueName,
  type FormulaRow,
  type SampleUnitField,
} from '@/features/configuracion/lib/quote-formula-rows'
import { FormulaGridTable } from './formula-grid-table'
import { FormulaTotalsPanel } from './formula-totals-panel'
import { FormulaDetailPanel } from './formula-detail-panel'
import { FormulaClientPreview } from './formula-client-preview'
import { chinaComputedForPreview } from '@/features/cotizaciones/lib/quote-client-preview'
import {
  buildTotalsDerivation,
  chinaSideCosts,
  usaSideCosts,
  type QuoteTotalsDerivation,
} from '@/features/cotizaciones/lib/quote-total-derivation'
import type { QuoteComputed } from '@/features/cotizaciones/usa/types'
import type {
  ChinaFormulaParams,
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'

/**
 * Orquestador de la grilla estilo planilla: dueño de la selección y de la
 * unidad de ejemplo (sandbox, nunca toca `values`/el borrador), corre los
 * motores reales para el cálculo en vivo y arma el lookup plano que
 * alimenta tanto la grilla como los dos paneles.
 *
 * `formulas-admin.tsx` lo monta con `key={source}`: al cambiar de origen
 * React lo remonta entero, así que la selección y la unidad de ejemplo
 * vuelven solas al default de ese origen — no hace falta un patrón de
 * resync manual acá.
 */
export function FormulaGrid({
  source,
  values,
  onChange,
  disabled,
  rates,
  readOnly,
}: {
  source: 'usa' | 'china'
  values: Record<string, number>
  onChange: (key: string, value: number) => void
  disabled?: boolean
  rates: QuoteRates | null
  /** Mirando una versión que no es el borrador: congela toda la grilla (y la
   * vista previa de cliente) como snapshot de sólo lectura — ver
   * `formulas-admin.tsx`. Distinto de `disabled` (bloqueo temporal mientras
   * hay un guardado en curso sobre el borrador). */
  readOnly?: boolean
}) {
  const bands = FORMULA_BANDS_BY_SOURCE[source]
  const rows = FORMULA_ROWS_BY_SOURCE[source]

  const [selectedId, setSelectedId] = useState(
    () => rows.find((r) => r.kind === 'param')!.id,
  )
  const [sampleUnit, setSampleUnit] = useState(() => defaultSampleUnit(source))

  // Sandbox de la vista previa "como la ve el cliente" (`FormulaClientPreview`):
  // cuenta especial USA es un input real del motor, así que activarla acá
  // re-ejecuta `computeQuote` de verdad, con el mismo `computed` que ya
  // alimenta "Totales" — no hay un segundo cálculo.
  const [specialAccountEnabled, setSpecialAccountEnabled] = useState(false)
  const [specialAccountAmount, setSpecialAccountAmount] = useState(
    () => values.quote_special_usa_account ?? 1000,
  )

  const computedValues: Partial<Record<ComputedValueName, number>> = {}
  let derivation: QuoteTotalsDerivation | null = null
  let previewComputed: QuoteComputed | null = null

  if (rates) {
    if (source === 'usa') {
      // Los inputs se hoistean para poder pasárselos al desglose: éste narra
      // el cálculo con los MISMOS números que recibió el motor, no con los del
      // borrador (los `??` de `defaultInputs` pueden diferir).
      const usaInputs: QuoteInputs = {
        ...defaultInputs(values as UsaFormulaParams, rates),
        ...sampleUnit,
        special_usa_account_enabled: specialAccountEnabled,
        special_usa_account: specialAccountAmount,
      }
      const computed = computeQuote(usaInputs)
      previewComputed = computed
      derivation = buildTotalsDerivation({
        source: 'usa',
        inputs: usaInputs,
        computed,
      })
      Object.assign(computedValues, {
        fob_base: computed.breakdown.fob_base,
        insurance: computed.breakdown.insurance,
        computed_cif: computed.computed_cif,
        computed_fees: computed.computed_fees,
        computed_transfer_usa: computed.computed_transfer_usa,
        computed_tax_ga: computed.computed_tax_ga,
        computed_tax_iva: computed.computed_tax_iva,
        computed_tax_ice: computed.computed_tax_ice,
        computed_tax_total: computed.computed_tax_total,
        computed_policy: computed.computed_policy,
        computed_participation_guarantee:
          computed.computed_participation_guarantee,
        computed_total_usd: computed.computed_total_usd,
        computed_total_bob: computed.computed_total_bob,
        usa_side_costs: usaSideCosts(computed),
      } satisfies Partial<Record<ComputedValueName, number>>)
    } else {
      const chinaInputs: ChinaInputs = {
        ...defaultChinaInputs(values as ChinaFormulaParams, rates),
        ...sampleUnit,
      }
      const computed = computeChinaQuote(chinaInputs)
      previewComputed = chinaComputedForPreview(computed)
      derivation = buildTotalsDerivation({
        source: 'china',
        inputs: chinaInputs,
        computed,
      })
      const { poliza } = computed
      Object.assign(computedValues, {
        fob_base: poliza.breakdown.fob_base,
        insurance: poliza.breakdown.insurance,
        computed_cif: poliza.computed_cif,
        computed_tax_ga: poliza.computed_tax_ga,
        computed_tax_iva: poliza.computed_tax_iva,
        computed_tax_ice: poliza.computed_tax_ice,
        computed_tax_total: poliza.computed_tax_total,
        computed_policy: poliza.computed_policy,
        transfer: computed.transfer,
        total_usd: computed.total_usd,
        total_bob: computed.total_bob,
        china_side_costs: chinaSideCosts(computed),
      } satisfies Partial<Record<ComputedValueName, number>>)
    }
  }

  function resolveValue(row: FormulaRow): number | null {
    switch (row.kind) {
      case 'rate':
        if (!rates) {
          return null
        }
        return row.rateKey === 'quote_official_dollar'
          ? rates.official_dollar
          : rates.blue_dollar
      case 'sample':
        return sampleUnit[row.sampleField] ?? row.defaultValue
      case 'param':
        if (row.computed) {
          return computedValues[row.computed] ?? null
        }
        return values[row.settingKey] ?? null
      case 'computed':
        return computedValues[row.computed] ?? null
    }
  }

  const selectedRow = findFormulaRow(source, selectedId)
  const precedentIds = new Set(selectedRow?.precedents ?? [])

  function onSampleChange(field: SampleUnitField, value: number) {
    setSampleUnit((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-1 basis-[560px]">
        <FormulaGridTable
          bands={bands}
          resolveValue={resolveValue}
          values={values}
          selectedId={selectedId}
          precedentIds={precedentIds}
          onSelect={setSelectedId}
          onParamChange={onChange}
          onSampleChange={onSampleChange}
          {...(disabled != null ? { disabled } : {})}
          {...(readOnly != null ? { readOnly } : {})}
        />
      </div>
      <div className="w-full flex-none space-y-3 lg:w-[320px]">
        <FormulaTotalsPanel derivation={derivation} />
        {previewComputed && (
          <FormulaClientPreview
            source={source}
            computed={previewComputed}
            {...(readOnly != null ? { readOnly } : {})}
            {...(source === 'usa'
              ? {
                  ...(values.quote_participation_guarantee_percent != null
                    ? {
                        participationGuaranteePercent:
                          values.quote_participation_guarantee_percent,
                      }
                    : {}),
                  specialAccount: {
                    enabled: specialAccountEnabled,
                    amount: specialAccountAmount,
                    onEnabledChange: setSpecialAccountEnabled,
                    onAmountChange: setSpecialAccountAmount,
                  },
                }
              : {})}
          />
        )}
        <FormulaDetailPanel source={source} row={selectedRow} />
      </div>
    </div>
  )
}
