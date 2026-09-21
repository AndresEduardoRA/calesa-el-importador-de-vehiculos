import { describe, expect, it } from 'vitest'
import {
  computeQuote,
  defaultInputs,
  quoteInsertRow,
  type QuoteInputs,
} from './build-quote-usa'
import type {
  QuoteRates,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'

/**
 * Caracterización del comportamiento ACTUAL de `computeQuote` — números
 * elegidos a mano y verificados con un cálculo aparte, no re-derivados de la
 * fórmula acá. Sirve de red de seguridad para mover la cuenta especial a la
 * base de `transfer_percent` (ver docs/DECISIONES.md).
 */
const BASE_INPUTS: QuoteInputs = {
  auction: 10000,
  crane: 500,
  transport: 800,
  fob_or_msrp: 12000,
  hybrid_export_cost: 300,
  special_usa_account_enabled: false,
  special_usa_account: 1000,
  commission: 400,
  documentation: 250,
  blue_dollar: 12.6,
  official_dollar: 12.26,
  customs_dollar: 7.2,
  fees_percent: 0.1,
  transfer_percent: 0.05,
  gasoline_dp_factor: 0.8,
  sure_percent: 0.02,
  flete: 600,
  gto_pto: 50,
  gto_garage: 100,
  utility: 20,
  ga_percent: 0.05,
  iva_percent: 0.13,
  ice_percent: 0.1,
  policy_garage_invoice: 100,
  policy_agencia: 150,
  policy_gas_and_sao: 70,
  policy_sales_invoice: 300,
  policy_storage: 160,
  participation_guarantee_percent: 0.15,
}

describe('computeQuote — cuenta especial USA', () => {
  it('deshabilitada: computed_transfer_usa sale de (auction + fees) * transfer_percent, sin la cuenta especial en la base', () => {
    const c = computeQuote(BASE_INPUTS)

    expect(c.computed_fees).toBe(1000) // 10000 * 0.10
    expect(c.computed_transfer_usa).toBe(550) // (10000 + 1000) * 0.05
    expect(c.computed_total_usd).toBe(17658.82)
    expect(c.computed_total_bob).toBe(221189.17)
    expect(c.computed_total_usd_blue).toBe(17554.7)
  })

  it('habilitada: la cuenta especial entra a la base de transfer_percent junto con auction y fees', () => {
    const c = computeQuote({
      ...BASE_INPUTS,
      special_usa_account_enabled: true,
    })

    // (10000 + 1000 + 1000) * 0.05 — antes daba 550, ahora paga giro.
    expect(c.computed_transfer_usa).toBe(600)
    // La cuenta especial sigue sumando una vez como costo, más los 50 extra
    // de comisión que generó al entrar a la base.
    expect(c.computed_total_usd).toBe(18708.82) // 17658.82 + 1000 + 50
    expect(c.computed_total_bob).toBe(234419.17)
    expect(c.computed_total_usd_blue).toBe(18604.7)
  })

  it('habilitada con monto 0 equivale a deshabilitada (usado por la vista previa de /configuracion/cotizacion)', () => {
    const enabledZero = computeQuote({
      ...BASE_INPUTS,
      special_usa_account_enabled: true,
      special_usa_account: 0,
    })
    const disabled = computeQuote(BASE_INPUTS)

    expect(enabledZero.computed_transfer_usa).toBe(
      disabled.computed_transfer_usa,
    )
    expect(enabledZero.computed_total_usd).toBe(disabled.computed_total_usd)
    expect(enabledZero.computed_total_bob).toBe(disabled.computed_total_bob)
  })
})

describe('computeQuote — fees y transferencia', () => {
  it('auction en 0 anula fees y, con ellos, la comisión por giro', () => {
    const c = computeQuote({ ...BASE_INPUTS, auction: 0 })

    expect(c.computed_fees).toBe(0)
    expect(c.computed_transfer_usa).toBe(0)
    expect(c.computed_participation_guarantee).toBe(0)
  })
})

describe('computeQuote — FOB base', () => {
  it('usa fob_or_msrp cuando es mayor a 0', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.breakdown.fob_base).toBe(9600) // 12000 * 0.8
  })

  it('cae a auction cuando fob_or_msrp es 0', () => {
    const c = computeQuote({ ...BASE_INPUTS, fob_or_msrp: 0 })
    expect(c.breakdown.fob_base).toBe(8000) // 10000 * 0.8
  })

  it('sin tabla ni remate la base es 0 y nada da NaN', () => {
    const c = computeQuote({ ...BASE_INPUTS, fob_or_msrp: 0, auction: 0 })
    expect(c.breakdown.fob_base).toBe(0)
    expect(Number.isFinite(c.computed_total_usd)).toBe(true)
    expect(Number.isFinite(c.computed_total_bob)).toBe(true)
  })
})

describe('computeQuote — CIF, impuestos y póliza', () => {
  it('CIF = fob_base + seguro + flete + costos fijos', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.breakdown.insurance).toBe(192) // 9600 * 0.02
    expect(c.breakdown.fixed_costs).toBe(170) // 50 + 100 + 20
    expect(c.breakdown.freight).toBe(600)
    expect(c.computed_cif).toBe(10562) // 9600 + 192 + 600 + 170
  })

  it('impuestos bolivianos: GA sobre CIF, ICE/IVA sobre CIF + GA', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.computed_tax_ga).toBe(528.1) // 10562 * 0.05
    expect(c.computed_tax_ice).toBe(1109.01) // (10562 + 528.1) * 0.10
    expect(c.computed_tax_iva).toBe(1441.71) // (10562 + 528.1) * 0.13, redondeado
    expect(c.computed_tax_total).toBe(3078.82)
  })

  it('póliza es la suma de los cinco cargos de despacho', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.computed_policy).toBe(780) // 100+150+70+300+160
  })
})

describe('computeQuote — garantía de participación', () => {
  it('es auction * participation_guarantee_percent y queda fuera de los totales', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.computed_participation_guarantee).toBe(1500) // 10000 * 0.15
    // 17658.82 no incluye los 1500 de garantía de participación.
    expect(c.computed_total_usd).toBe(17658.82)
  })
})

describe('computeQuote — tipo de cambio', () => {
  it('totalUsdBlue vuelve a expresar todo al tipo paralelo', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.computed_total_usd_blue).toBe(17554.7)
  })

  it('blue_dollar en 0 da totalUsdBlue en 0 en vez de dividir por cero', () => {
    const c = computeQuote({ ...BASE_INPUTS, blue_dollar: 0 })
    expect(c.computed_total_usd_blue).toBe(0)
    expect(c.computed_total_bob).toBe(47309.17) // sólo la parte oficial (taxTotal + policy)
  })

  it('los dos tipos de cambio en 0 no producen ningún Infinity', () => {
    const c = computeQuote({
      ...BASE_INPUTS,
      blue_dollar: 0,
      official_dollar: 0,
    })
    expect(Number.isFinite(c.computed_total_usd_blue)).toBe(true)
    expect(Number.isFinite(c.computed_total_bob)).toBe(true)
  })
})

describe('computeQuote — constants_snapshot', () => {
  it('refleja el valor crudo de special_usa_account/enabled aunque esté deshabilitada', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.constants_snapshot.special_usa_account_enabled).toBe(false)
    expect(c.constants_snapshot.special_usa_account).toBe(1000)
  })
})

describe('defaultInputs', () => {
  const params: UsaFormulaParams = {
    quote_commission: 400,
    quote_documentation: 250,
    quote_fees_percent: 0.1,
    quote_hybrid_export_cost: 300,
    quote_special_usa_account: 750,
    quote_ga_percent: 0.05,
    quote_iva_percent: 0.13,
    quote_ice_percent: 0.1,
    quote_participation_guarantee_percent: 0.15,
    quote_gasoline_dp_factor: 0.8,
    quote_transfer_percent: 0.05,
    quote_sure_percent: 0.02,
    quote_flete: 600,
    quote_gto_pto: 50,
    quote_gto_garage: 100,
    quote_utility: 20,
    quote_policy_garage_invoice: 100,
    quote_policy_agencia: 150,
    quote_policy_gas_and_sao: 70,
    quote_policy_sales_invoice: 300,
    quote_policy_storage: 160,
  }
  const rates: QuoteRates = {
    blue_dollar: 12.6,
    official_dollar: 12.26,
    customs_dollar: 7.2,
  }

  it('la cuenta especial arranca deshabilitada, con el monto de app_settings', () => {
    const inputs = defaultInputs(params, rates)
    expect(inputs.special_usa_account_enabled).toBe(false)
    expect(inputs.special_usa_account).toBe(750)
  })

  it('cae a 1000 si el parámetro publicado no trae special_usa_account', () => {
    const { quote_special_usa_account: _unused, ...rest } = params
    const inputs = defaultInputs(rest as UsaFormulaParams, rates)
    expect(inputs.special_usa_account).toBe(1000)
  })
})

describe('quoteInsertRow', () => {
  it('special_usa_account_enabled cae a false y special_usa_account a null si el input no los define', () => {
    const {
      special_usa_account_enabled: _e,
      special_usa_account: _a,
      ...rest
    } = BASE_INPUTS
    const input = rest as QuoteInputs
    const computed = computeQuote(input)
    const row = quoteInsertRow(input, computed, 'advisor-1')

    expect(row.special_usa_account_enabled).toBe(false)
    expect(row.special_usa_account).toBeNull()
  })

  it('propaga special_usa_account_enabled/special_usa_account cuando sí vienen en el input', () => {
    const input = { ...BASE_INPUTS, special_usa_account_enabled: true }
    const computed = computeQuote(input)
    const row = quoteInsertRow(input, computed, 'advisor-1')

    expect(row.special_usa_account_enabled).toBe(true)
    expect(row.special_usa_account).toBe(1000)
    expect(row.computed_transfer_usa).toBe(computed.computed_transfer_usa)
  })
})

describe('quoteInsertRow — exchange_mode', () => {
  it('"unified" no cambia ningún computed_* respecto de "blue": solo cambia la columna exchange_mode', () => {
    const computed = computeQuote(BASE_INPUTS)
    const blueRow = quoteInsertRow(BASE_INPUTS, computed, 'advisor-1', {
      exchange_mode: 'blue',
    })
    const unifiedRow = quoteInsertRow(BASE_INPUTS, computed, 'advisor-1', {
      exchange_mode: 'unified',
    })

    const { exchange_mode: blueMode, ...blueRest } = blueRow
    const { exchange_mode: unifiedMode, ...unifiedRest } = unifiedRow

    expect(blueMode).toBe('blue')
    expect(unifiedMode).toBe('unified')
    expect(unifiedRest).toEqual(blueRest)
  })

  it('sin links.exchange_mode, la fila persiste null (el fallback a "both" vive aguas abajo)', () => {
    const computed = computeQuote(BASE_INPUTS)
    const row = quoteInsertRow(BASE_INPUTS, computed, 'advisor-1')
    expect(row.exchange_mode).toBeNull()
  })
})
