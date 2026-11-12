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
import { engineOfficialDollar } from '@/features/configuracion/lib/quote-settings'
import { buildUsaCardContext } from '@/features/cotizaciones/lib/card-context/usa'
import { roundCardLine } from '@/features/cotizaciones/lib/card-lines'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import type { QuoteBuildParams } from './build-quote-usa-export-data'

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
    // Lado EE. UU. 13.800 + nacionalización 3.858,82 → 3.859 (una fila, a dólar
    // entero) = 17.659. Antes 17.658,82: el total sumaba los centavos.
    expect(c.computed_total_usd).toBe(17659)
    expect(c.computed_total_bob).toBe(221191.34) // 13.800 × 12,6 + 3.859 × 12,26
    expect(c.computed_total_usd_blue).toBe(17554.87)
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
    expect(c.computed_total_usd).toBe(18709) // 17659 + 1000 + 50
    expect(c.computed_total_bob).toBe(234421.34)
    expect(c.computed_total_usd_blue).toBe(18604.87)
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
    // 17659 no incluye los 1500 de garantía de participación.
    expect(c.computed_total_usd).toBe(17659)
  })
})

describe('computeQuote — tipo de cambio', () => {
  it('totalUsdBlue vuelve a expresar todo al tipo paralelo', () => {
    const c = computeQuote(BASE_INPUTS)
    expect(c.computed_total_usd_blue).toBe(17554.87)
  })

  it('blue_dollar en 0 da totalUsdBlue en 0 en vez de dividir por cero', () => {
    const c = computeQuote({ ...BASE_INPUTS, blue_dollar: 0 })
    expect(c.computed_total_usd_blue).toBe(0)
    expect(c.computed_total_bob).toBe(47311.34) // sólo la parte oficial: 3.859 × 12,26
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
  const rates: QuoteRates = { blue_dollar: 12.6, official_dollar: 12.26 }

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

describe('computeQuote — el total es la suma de las líneas de la tarjeta', () => {
  const MODES = ['official', 'blue', 'unified', 'both'] as const

  /** Calcula como la pantalla (el motor ve el oficial que le toca al modo) y
   * arma el card-context con lo que devolvió. */
  function render(input: QuoteInputs, mode: ExchangeMode, vehicleType: string) {
    const c = computeQuote({
      ...input,
      official_dollar: engineOfficialDollar(mode, input),
    })
    const ctx = buildUsaCardContext({
      quoteId: 'q',
      date: '2026-11-11',
      title: 't',
      asesor: 'Ana Perez',
      vehicleType,
      kind: 'preliminary',
      auction: input.auction,
      transfer_percent: input.transfer_percent,
      crane: input.crane,
      hybrid_export_cost: input.hybrid_export_cost,
      transport: input.transport,
      commission: input.commission,
      documentation: input.documentation,
      special_usa_account_enabled: input.special_usa_account_enabled ?? false,
      special_usa_account: input.special_usa_account ?? 0,
      blue_dollar: input.blue_dollar,
      official_dollar: engineOfficialDollar(mode, input),
      computed_fees: c.computed_fees,
      computed_transfer_usa: c.computed_transfer_usa,
      computed_policy: c.computed_policy,
      computed_tax_ga: c.computed_tax_ga,
      computed_tax_ice: c.computed_tax_ice,
      computed_tax_iva: c.computed_tax_iva,
      computed_total_usd_blue: c.computed_total_usd_blue,
      computed_total_bob: c.computed_total_bob,
      computed_total_usd: c.computed_total_usd,
      exchangeMode: mode,
    } satisfies QuoteBuildParams)
    // Las filas con monto que muestra la plantilla semilla de USA.
    const rows = [
      ctx.auction,
      ...(ctx.special_usa_account_enabled ? [ctx.special_usa_account] : []),
      ctx.fees,
      ctx.transfer_usa,
      ctx.crane,
      ...(ctx.show_hybrid_export ? [ctx.hybrid_export_cost] : []),
      ctx.transport,
      ctx.commission,
      ...(ctx.show_documentation ? [ctx.documentation] : []),
      ...(ctx.show_policy ? [ctx.nationalization] : []),
    ]
    const sum = rows.reduce((acc, v) => acc + roundCardLine(v), 0)
    return { c, ctx, sum }
  }

  // Subasta 1.004, fees 10 % (100,40), transferencia 4 % (44,18): la tarjeta
  // muestra 1.004 + 100 + 44 = 1.148; el motor anterior daba 1.148,58 → 1.149.
  // USA → Chile no nacionaliza: se aísla el redondeo de las líneas.
  const CHILE: QuoteInputs = {
    ...BASE_INPUTS,
    auction: 1004,
    crane: 0,
    transport: 0,
    hybrid_export_cost: 0,
    commission: 0,
    documentation: 0,
    fees_percent: 0.1,
    transfer_percent: 0.04,
    special_usa_account_enabled: false,
    fob_or_msrp: 0,
    // Lo que `toQuoteInputs` pone en 0 con USA → Chile: sin nacionalización.
    gasoline_dp_factor: 0,
    ga_percent: 0,
    iva_percent: 0,
    ice_percent: 0,
    policy_garage_invoice: 0,
    policy_agencia: 0,
    policy_gas_and_sao: 0,
    policy_sales_invoice: 0,
    policy_storage: 0,
  }

  it.each(MODES)('caso 1.004 (USA → Chile) en %s: total 1.148', (mode) => {
    const { c, ctx, sum } = render(CHILE, mode, 'usa_chile')
    expect(sum).toBe(1148)
    expect(c.computed_total_usd).toBe(1148)
    // Sin nacionalización los dos dólares no se mezclan: lo que muestra es la
    // suma, y los Bs son esa suma × paralelo, en cualquier modo.
    expect(ctx.total_usd_display).toBe(1148)
    expect(c.computed_total_bob).toBe(Math.round(1148 * 12.6 * 100) / 100)
  })

  // Con nacionalización: Auto, subasta 1.004 y FOB 12.000, que deja centavos en
  // los impuestos (la fila «Nacionalización» a centavos: 3.858,82 → 3.859).
  const AUTO: QuoteInputs = {
    ...BASE_INPUTS,
    auction: 1004,
    fob_or_msrp: 12000,
    // Un Auto no lleva export híbrido (`toQuoteInputs` lo pone en 0).
    hybrid_export_cost: 0,
  }

  it.each(MODES)(
    'Auto con nacionalización en %s: el total es la suma de lo que muestra el card-context',
    (mode) => {
      const { c, ctx, sum } = render(AUTO, mode, 'auto')
      // El total USD (nominal) es siempre la suma de las filas redondeadas.
      expect(c.computed_total_usd).toBe(sum)
      expect(Number.isInteger(c.computed_total_usd)).toBe(true)
      const side = c.lines.usa_side
      const nat = c.lines.nationalization
      expect(side + nat).toBe(sum)
      // Los Bs salen de las mismas líneas: cada lado a su tasa.
      const official = engineOfficialDollar(mode, AUTO)
      expect(c.computed_total_bob).toBe(
        Math.round((side * 12.6 + nat * official) * 100) / 100,
      )
      if (mode === 'official') {
        expect(ctx.total_usd_display).toBe(sum)
      } else if (mode === 'unified') {
        // Un solo dólar: USD = suma y Bs = suma × paralelo.
        expect(ctx.total_usd_display).toBe(sum)
        expect(c.computed_total_bob).toBe(Math.round(sum * 12.6 * 100) / 100)
      } else {
        // Paralelo y Ambos: la nacionalización va al oficial y el total se
        // expresa en paralelo (Bs / paralelo), sobre las mismas líneas.
        expect(ctx.total_usd_display).toBe(c.computed_total_usd_blue)
        expect(c.computed_total_usd_blue).toBeCloseTo(
          (side * 12.6 + nat * 12.26) / 12.6,
          2,
        )
      }
    },
  )

  it('la cuenta anterior (sumar exacto y redondear al final) daba $1 más que la tarjeta', () => {
    const exact = 1004 + 1004 * 0.1 + (1004 + 1004 * 0.1) * 0.04
    expect(Math.round(exact)).toBe(1149) // antes
    expect(computeQuote(CHILE).computed_total_usd).toBe(1148) // ahora
  })
})
