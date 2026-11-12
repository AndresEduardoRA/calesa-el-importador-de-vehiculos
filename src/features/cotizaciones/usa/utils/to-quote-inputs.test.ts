import { describe, expect, it } from 'vitest'
import {
  USA_FORMULA_KEYS,
  type UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import {
  EXCHANGE_MODE_VALUES,
  type ExchangeMode,
} from '@/features/configuracion/lib/quote-settings'
import { buildUsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import { sumCardLines } from '@/features/cotizaciones/lib/card-lines'
import { computeQuote } from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { QuoteBuildParams } from '@/features/cotizaciones/usa/lib/build-quote-usa-export-data'
import type {
  VehicleType,
  WizardState,
} from '@/features/cotizaciones/usa/types'
import { initState, toQuoteInputs } from '@/features/cotizaciones/usa/utils'

/**
 * En modo Unificado el total de una cotización USA es EXACTAMENTE la suma de
 * las líneas de la «Vista previa»: el motor ve oficial = paralelo
 * (`engineOfficialDollar`), así que la nacionalización se convierte al mismo
 * dólar que el resto. Oficial, Paralelo y Ambos no se mueven.
 */

const FORMULA = Object.fromEntries(
  USA_FORMULA_KEYS.map((k) => [k, 0]),
) as unknown as UsaFormulaParams

const PARAMS: UsaFormulaParams = {
  ...FORMULA,
  quote_commission: 500,
  quote_documentation: 700,
  quote_fees_percent: 0.13,
  quote_transfer_percent: 0.04,
  quote_gasoline_dp_factor: 1,
  quote_sure_percent: 0.02,
  quote_flete: 900,
  quote_gto_pto: 35,
  quote_gto_garage: 200,
  quote_utility: 20,
  quote_ga_percent: 0.05,
  quote_iva_percent: 0.1494,
  quote_ice_percent: 0.15,
  quote_policy_garage_invoice: 100,
  quote_policy_agencia: 150,
  quote_policy_gas_and_sao: 70,
  quote_policy_sales_invoice: 300,
  quote_policy_storage: 160,
  quote_participation_guarantee_percent: 0.15,
}
// Oficial MENOR que el paralelo: es el caso donde el bug se ve.
const RATES = { blue_dollar: 12.3, official_dollar: 11.84 }

function stateOf(
  type: VehicleType,
  over: Partial<WizardState> = {},
): WizardState {
  return {
    ...initState(PARAMS, RATES),
    auction: 20000,
    transport: 1500,
    crane: 400,
    fob_or_msrp: 45000,
    hybrid_export_cost: 1200,
    vehicleType: type,
    title: 'Toyota Corolla',
    ...over,
  }
}

/** Lo mismo que `buildWizardPreviewParams` de `usa/components/quote/index.tsx`. */
function previewParams(
  state: WizardState,
  mode: ExchangeMode,
): QuoteBuildParams {
  const inputs = toQuoteInputs(state, mode)
  const c = computeQuote(inputs)
  return {
    quoteId: 'preview',
    date: '',
    exchangeMode: mode,
    showBob: true,
    vehicleType: state.vehicleType ?? undefined,
    kind: state.kind,
    title: state.title,
    asesor: 'Test',
    auction: state.auction,
    transfer_percent: state.transfer_percent,
    crane: state.crane,
    hybrid_export_cost: inputs.hybrid_export_cost,
    transport: state.transport,
    commission: state.commission,
    documentation: inputs.documentation,
    special_usa_account_enabled: state.special_usa_account_enabled,
    special_usa_account: state.special_usa_account,
    blue_dollar: state.blue_dollar,
    official_dollar: inputs.official_dollar,
    computed_fees: c.computed_fees,
    computed_transfer_usa: c.computed_transfer_usa,
    computed_policy: c.computed_policy,
    computed_tax_ga: c.computed_tax_ga,
    computed_tax_ice: c.computed_tax_ice,
    computed_tax_iva: c.computed_tax_iva,
    computed_total_usd: c.computed_total_usd,
    computed_total_usd_blue: c.computed_total_usd_blue,
    computed_total_bob: c.computed_total_bob,
  }
}

/** La suma de las líneas que la tarjeta muestra (sin la garantía: va aparte),
 * cada una a dólar entero: como las muestra `formatInteger`. */
function sumOfCardLines(state: WizardState, mode: ExchangeMode): number {
  const ctx = buildUsaCardContext(previewParams(state, mode))
  return sumCardLines([
    ctx.auction,
    ctx.special_usa_account_enabled ? ctx.special_usa_account : 0,
    ctx.fees,
    ctx.transfer_usa,
    ctx.crane,
    ctx.show_hybrid_export ? ctx.hybrid_export_cost : 0,
    ctx.transport,
    ctx.commission,
    ctx.show_documentation ? ctx.documentation : 0,
    ctx.show_policy ? ctx.nationalization : 0,
  ])
}

const TYPES: VehicleType[] = ['auto', 'hybrid', 'usa_chile']

describe('toQuoteInputs — el dólar oficial que ve el motor', () => {
  it('unificado: official_dollar = blue_dollar, sin tocar el resto', () => {
    const state = stateOf('auto')
    const unified = toQuoteInputs(state, 'unified')
    expect(unified.official_dollar).toBe(RATES.blue_dollar)
    expect({ ...unified, official_dollar: 0 }).toEqual({
      ...toQuoteInputs(state, 'blue'),
      official_dollar: 0,
    })
  })

  it.each(['official', 'blue', 'both'] as const)(
    '%s: el oficial tipeado llega intacto al motor',
    (mode) => {
      const state = stateOf('auto')
      expect(toQuoteInputs(state, mode).official_dollar).toBe(
        RATES.official_dollar,
      )
    },
  )

  it('no muta el estado: volver a Paralelo recupera el oficial tipeado', () => {
    const state = stateOf('auto')
    toQuoteInputs(state, 'unified')
    expect(state.official_dollar).toBe(RATES.official_dollar)
    expect(toQuoteInputs(state, 'blue').official_dollar).toBe(
      RATES.official_dollar,
    )
  })

  it('Oficial, Paralelo y Ambos dan exactamente el mismo cálculo', () => {
    for (const type of TYPES) {
      const state = stateOf(type)
      const official = computeQuote(toQuoteInputs(state, 'official'))
      expect(computeQuote(toQuoteInputs(state, 'blue'))).toEqual(official)
      expect(computeQuote(toQuoteInputs(state, 'both'))).toEqual(official)
    }
  })

  it('con oficial < paralelo, Unificado sube el total paralelo y el Bs', () => {
    const state = stateOf('auto')
    const blue = computeQuote(toQuoteInputs(state, 'blue'))
    const unified = computeQuote(toQuoteInputs(state, 'unified'))
    expect(unified.computed_total_usd_blue).toBeGreaterThan(
      blue.computed_total_usd_blue,
    )
    expect(unified.computed_total_bob).toBeGreaterThan(blue.computed_total_bob)
    // La suma nominal no depende del oficial: no se mueve.
    expect(unified.computed_total_usd).toBe(blue.computed_total_usd)
  })
})

describe('USA en Unificado — el total es la suma de las líneas de la tarjeta', () => {
  it.each(TYPES)('%s: USD = suma de las líneas', (type) => {
    const state = stateOf(type)
    const c = computeQuote(toQuoteInputs(state, 'unified'))
    const sum = sumOfCardLines(state, 'unified')
    // Igualdad exacta: el motor suma las mismas líneas redondeadas que la tarjeta.
    expect(c.computed_total_usd_blue).toBe(sum)
    expect(c.computed_total_usd).toBe(sum)
    expect(
      buildUsaCardContext(previewParams(state, 'unified')).total_usd_display,
    ).toBe(c.computed_total_usd_blue)
  })

  it.each(TYPES)('%s: Bs = suma × paralelo', (type) => {
    const state = stateOf(type)
    const c = computeQuote(toQuoteInputs(state, 'unified'))
    const sum = sumOfCardLines(state, 'unified')
    expect(c.computed_total_bob).toBe(
      Math.round(sum * RATES.blue_dollar * 100) / 100,
    )
  })

  it('con la cuenta especial encendida también suma', () => {
    const state = stateOf('auto', {
      special_usa_account_enabled: true,
      special_usa_account: 1000,
    })
    const c = computeQuote(toQuoteInputs(state, 'unified'))
    expect(c.computed_total_usd_blue).toBe(sumOfCardLines(state, 'unified'))
  })

  it('USA → Chile: la nacionalización escondida vale 0 y no entra al total', () => {
    const state = stateOf('usa_chile')
    const c = computeQuote(toQuoteInputs(state, 'unified'))
    expect(c.computed_policy + c.computed_tax_total).toBe(0)
    expect(c.computed_total_usd_blue).toBe(c.computed_total_usd)
  })

  it('los otros modos conservan la brecha: el total paralelo queda bajo la suma', () => {
    const state = stateOf('auto')
    for (const mode of EXCHANGE_MODE_VALUES.filter((m) => m !== 'unified')) {
      const c = computeQuote(toQuoteInputs(state, mode))
      expect(c.computed_total_usd_blue).toBeLessThan(c.computed_total_usd)
    }
  })
})
