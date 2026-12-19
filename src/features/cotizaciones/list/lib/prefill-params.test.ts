import { describe, expect, it } from 'vitest'
import {
  USA_FORMULA_KEYS,
  type UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import { buildUsaEditPrefill } from '@/features/cotizaciones/lib/quote-edit-prefill'
import { buildUsaPrefillParams } from '@/features/cotizaciones/list/lib/prefill-params'
import {
  computeQuote,
  quoteInsertRow,
  type QuoteLinks,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { QuoteDetail, QuoteWithLinks } from '@/features/cotizaciones/types'
import type {
  VehicleType,
  WizardState,
} from '@/features/cotizaciones/usa/types'
import { initState, toQuoteInputs } from '@/features/cotizaciones/usa/utils'
import { buildWizardPrefillFromParams } from '@/features/cotizaciones/usa/utils/prefill'

/**
 * «Cotizar de nuevo» y Editar de una cotización USA, de punta a punta: la
 * cotización que el cotizador guarda → los parámetros de la URL → el estado con
 * el que el cotizador vuelve a abrir. Los números son los del diagnóstico de
 * `docs/PENDIENTES.md` (USA → Chile reabierta y pasada a Auto: 26.204 contra 43.980).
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
const RATES = { blue_dollar: 12, official_dollar: 11.9 }

/** Lo que el cotizador lleva a la fila: el estado, ya pasado por `toQuoteInputs`. */
function quoteOf(type: VehicleType, fob = 45000): QuoteDetail {
  const state: WizardState = {
    ...initState(PARAMS, RATES),
    auction: 20000,
    transport: 1500,
    fob_or_msrp: fob,
    vehicleType: type,
    title: 'Toyota Corolla',
  }
  const inputs = toQuoteInputs(state, 'blue')
  // Como `useQuoteSave`: el valor tabla viaja en los vínculos con cualquier tipo, y
  // `quoteInsertRow` decide que sólo se guarda con USA → Chile.
  const links: QuoteLinks = {
    vehicle_type: type,
    title: state.title,
    table_value_input: fob,
  }
  const row = quoteInsertRow(inputs, computeQuote(inputs), 'u1', links)
  return {
    ...row,
    id: 'q1',
    created_at: '2026-11-05T15:00:00Z',
    kind: 'preliminary',
    lead: null,
    vehicle: null,
  } as unknown as QuoteDetail
}

/** El estado con el que el cotizador abre una cotización guardada (`index.tsx:197`). */
function reopen(quote: QuoteDetail): WizardState {
  const prefill = buildUsaEditPrefill(quote, 'blue')
  return { ...initState(PARAMS, RATES), ...prefill.state }
}

function totalOf(state: WizardState): number {
  return computeQuote(toQuoteInputs(state, 'blue')).computed_total_usd_blue
}

/** Lo que `selectVehicleType` hace al elegir una pill (sólo cambian estos tres). */
function chooseType(state: WizardState, type: VehicleType): WizardState {
  return {
    ...state,
    vehicleType: type,
    documentation:
      type === 'auto' || type === 'hybrid' ? PARAMS.quote_documentation : 0,
    hybrid_export_cost: 0,
  }
}

/** Los campos que `toQuoteInputs` pone en 0 con USA → Chile y que el prefill no debe llevar. */
const ZEROED = [
  'gasoline_dp_factor',
  'ga_percent',
  'iva_percent',
  'ice_percent',
  'policy_garage_invoice',
  'policy_agencia',
  'policy_gas_and_sao',
  'policy_sales_invoice',
  'policy_storage',
]

describe('USA → Chile: lo que viaja al reabrirla', () => {
  const params = buildUsaPrefillParams(
    quoteOf('usa_chile') as unknown as QuoteWithLinks,
    'blue',
  )

  it('no emite lo que el tipo guardó en 0: factor DP, GA/IVA/ICE y los cinco rubros de la póliza', () => {
    expect(params.get('vehicle_type')).toBe('usa_chile')
    for (const k of ZEROED) {
      expect(params.has(k), k).toBe(false)
    }
  })

  it('lo que el motor no apaga sí viaja', () => {
    for (const k of [
      'sure_percent',
      'flete',
      'gto_pto',
      'gto_garage',
      'utility',
    ]) {
      expect(params.has(k), k).toBe(true)
    }
  })

  it('devuelve el valor tabla que cargó el asesor, aunque la columna quedó en 0', () => {
    expect(quoteOf('usa_chile').fob_or_msrp).toBe(0)
    expect(params.get('fob_or_msrp')).toBe('45000')
  })

  it('reabre con los % y la póliza de la fórmula, y con el valor tabla', () => {
    const state = reopen(quoteOf('usa_chile'))
    expect(state.gasoline_dp_factor).toBe(PARAMS.quote_gasoline_dp_factor)
    expect(state.ga_percent).toBe(PARAMS.quote_ga_percent)
    expect(state.iva_percent).toBe(PARAMS.quote_iva_percent)
    expect(state.policy_agencia).toBe(PARAMS.quote_policy_agencia)
    expect(state.fob_or_msrp).toBe(45000)
  })

  it('mientras siga en USA → Chile, reabrirla y guardarla no mueve el total (25.504)', () => {
    const original = computeQuote(
      toQuoteInputs(reopen(quoteOf('usa_chile')), 'blue'),
    )
    expect(original.computed_total_usd_blue).toBe(
      quoteOf('usa_chile').computed_total_usd_blue,
    )
    expect(Math.round(original.computed_total_usd)).toBe(25504)
  })

  it('pasada a Auto, da el total de una Auto hecha desde cero con los mismos números (43.980)', () => {
    const auto = chooseType(reopen(quoteOf('usa_chile')), 'auto')
    const fromScratch = chooseType(
      {
        ...initState(PARAMS, RATES),
        auction: 20000,
        transport: 1500,
        fob_or_msrp: 45000,
      },
      'auto',
    )
    expect(totalOf(auto)).toBe(totalOf(fromScratch))
    expect(Math.round(totalOf(auto))).toBe(43980)
  })

  it('«Cotizar de nuevo» (sin `kind` ni `invoice_*`) lleva lo mismo', () => {
    const prefill = buildWizardPrefillFromParams(
      Object.fromEntries(params.entries()),
    )
    expect(prefill?.state?.fob_or_msrp).toBe(45000)
    for (const k of ZEROED) {
      expect(prefill?.state, k).not.toHaveProperty(k)
    }
  })
})

describe('USA → Chile sin valor tabla (guardada antes del arreglo)', () => {
  it('no lleva valor tabla: el estado queda en 0 y la cuenta cae en la subasta', () => {
    const quote = quoteOf('usa_chile', 0)
    const params = buildUsaPrefillParams(
      quote as unknown as QuoteWithLinks,
      'blue',
    )
    expect(params.get('fob_or_msrp')).toBe('0')
    for (const k of ZEROED) {
      expect(params.has(k), k).toBe(false)
    }
    expect(reopen(quote).fob_or_msrp).toBe(0)
  })
})

describe('los demás tipos siguen como hoy', () => {
  it.each(['moto', 'auto', 'hybrid'] as const)(
    '%s: reabrirla da el mismo estado y el mismo total, y no guarda el valor tabla aparte',
    (type) => {
      const quote = quoteOf(type)
      expect(quote.constants_snapshot).not.toHaveProperty('table_value_input')
      const params = buildUsaPrefillParams(
        quote as unknown as QuoteWithLinks,
        'blue',
      )
      expect(params.get('fob_or_msrp')).toBe('45000')
      for (const k of ZEROED) {
        expect(params.has(k), k).toBe(true)
      }
      expect(totalOf(reopen(quote))).toBe(quote.computed_total_usd_blue)
    },
  )

  it('Auto → USA → Chile → Auto: el estado conserva todo', () => {
    const auto = reopen(quoteOf('auto'))
    const back = chooseType(chooseType(auto, 'usa_chile'), 'auto')
    expect(totalOf(back)).toBe(totalOf(auto))
  })
})
