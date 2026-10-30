import { describe, expect, it } from 'vitest'

import type {
  DealerFormulaParams,
  UsaFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import {
  computeQuote,
  defaultInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'

import {
  computeDealerQuote,
  dealerContainerDefaults,
  dealerQuoteError,
  dealerQuoteRow,
  defaultDealerInputs,
  type DealerInputs,
} from './build-quote-dealer'

/** La v1 publicada (migración 20261030120000 y su espejo en el seed). */
const V1: DealerFormulaParams = {
  quote_dealer_transport_20: 9000,
  quote_dealer_transport_40: 5300,
  quote_dealer_hybrid_export_20: 1200,
  quote_dealer_hybrid_export_40: 600,
  quote_dealer_fees_percent: 0.1,
  quote_dealer_crane: 1200,
  quote_dealer_commission: 1000,
  quote_dealer_documentation: 700,
  quote_transfer_percent: 0.04,
  quote_gasoline_dp_factor: 1,
  quote_sure_percent: 0.02,
  quote_flete: 900,
  quote_gto_pto: 35,
  quote_gto_garage: 200,
  quote_utility: 20,
  quote_policy_garage_invoice: 100,
  quote_policy_agencia: 150,
  quote_policy_gas_and_sao: 70,
  quote_policy_sales_invoice: 300,
  quote_policy_storage: 160,
  quote_ga_percent: 0.05,
  quote_iva_percent: 0.1494,
  quote_ice_percent: 0.15,
}

/** Los tipos de cambio del test dorado del Excel. */
const RATES = { official_dollar: 11.84, blue_dollar: 12.3 }

function quote(
  container: 20 | 40,
  over: Partial<DealerInputs> = {},
): DealerInputs {
  return { ...defaultDealerInputs(V1, RATES, container), ...over }
}

describe('Compra directa USA — los dorados del Excel (TCO 11,84 · TCP 12,30)', () => {
  it('20 Tn, dealer 65.000, póliza 23.000 → 109.600', () => {
    const c = computeDealerQuote(
      quote(20, { dealer_price: 65000, policy_manual_usd: 23000 }),
    )
    expect(c.fees).toBe(6500)
    expect(c.transfer).toBe(2860)
    // 65.000 + 6.500 + 2.860 + 1.200 + 9.000 + 1.200 + 1.000 + 700
    expect(c.usa_side_usd).toBe(87460)
    expect(c.nationalization_usd).toBe(23000)
    expect(c.total_bob).toBe(1348078)
    // 1.348.078 / 12,30 = 109.599,84 → el Excel redondea a dólar entero
    expect(c.total_bob / 12.3).toBeCloseTo(109599.84, 2)
    expect(c.total_usd_blue).toBe(109600)
    expect(c.total_usd).toBe(110460)
  })

  it('40 Tn, dealer 36.000, póliza 14.000 → 63.460', () => {
    const c = computeDealerQuote(
      quote(40, { dealer_price: 36000, policy_manual_usd: 14000 }),
    )
    expect(c.fees).toBe(3600)
    expect(c.transfer).toBe(1584)
    // 36.000 + 3.600 + 1.584 + 1.200 + 5.300 + 600 + 1.000 + 700
    expect(c.usa_side_usd).toBe(49984)
    expect(c.total_bob).toBe(780563.2)
    // 780.563,20 / 12,30 = 63.460,42
    expect(c.total_bob / 12.3).toBeCloseTo(63460.42, 2)
    expect(c.total_usd_blue).toBe(63460)
    expect(c.total_usd).toBe(63984)
  })
})

describe('contenedor', () => {
  it('20 Tn: transporte 9.000 y export 1.200; 40 Tn: 5.300 y 600', () => {
    expect(dealerContainerDefaults(V1, 20)).toEqual({
      transport: 9000,
      hybrid_export_cost: 1200,
    })
    expect(dealerContainerDefaults(V1, 40)).toEqual({
      transport: 5300,
      hybrid_export_cost: 600,
    })
  })

  it('los demás defaults no dependen del contenedor', () => {
    const a = defaultDealerInputs(V1, RATES, 20)
    const b = defaultDealerInputs(V1, RATES, 40)
    for (const key of [
      'fees_percent',
      'transfer_percent',
      'crane',
      'commission',
      'documentation',
    ] as const) {
      expect(a[key]).toBe(b[key])
    }
    expect(a).toMatchObject({
      fees_percent: 0.1,
      transfer_percent: 0.04,
      crane: 1200,
      commission: 1000,
      documentation: 700,
      policy_manual_usd: null,
    })
  })
})

describe('export híbrido', () => {
  it('quitarlo en 20 Tn baja exactamente 1.200 dólares: 108.400', () => {
    const c = computeDealerQuote(
      quote(20, {
        dealer_price: 65000,
        policy_manual_usd: 23000,
        hybrid_export_cost: null,
      }),
    )
    expect(c.hybrid_export).toBe(0)
    expect(c.usa_side_usd).toBe(86260)
    expect(c.total_usd_blue).toBe(108400)
    expect(c.constants_snapshot.hybrid_export_removed).toBe(true)
  })

  it('con el export puesto, el snapshot no lleva la bandera', () => {
    const c = computeDealerQuote(quote(20, { dealer_price: 65000 }))
    expect(c.constants_snapshot).not.toHaveProperty('hybrid_export_removed')
  })
})

describe('póliza', () => {
  it('por fórmula es la del motor USA con los mismos params sobre el valor tabla', () => {
    const inputs = quote(20, { dealer_price: 65000, table_value: 48000 })
    const c = computeDealerQuote(inputs)

    // Mismo cálculo por el camino de USA, con el lado subasta en 0.
    const usaParams = {
      ...V1,
      quote_commission: 0,
      quote_documentation: 0,
      quote_fees_percent: 0,
      quote_hybrid_export_cost: 0,
      quote_special_usa_account: 0,
      quote_participation_guarantee_percent: 0,
      quote_transfer_percent: 0,
    } as unknown as UsaFormulaParams
    const usa = computeQuote({
      ...defaultInputs(usaParams, RATES),
      fob_or_msrp: 48000,
    })

    expect(c.poliza.computed_cif).toBe(usa.computed_cif)
    expect(c.nationalization_usd).toBeCloseTo(
      usa.computed_tax_total + usa.computed_policy,
      2,
    )
    expect(c.policy_manual).toBe(false)
    expect(c.constants_snapshot).not.toHaveProperty('policy_manual')
    expect(c.constants_snapshot.nationalization_usd).toBe(c.nationalization_usd)
  })

  it('sin valor tabla, la base es el precio del dealer (la regla de USA)', () => {
    const sinTabla = computeDealerQuote(quote(20, { dealer_price: 30000 }))
    const conTabla = computeDealerQuote(
      quote(20, { dealer_price: 30000, table_value: 30000 }),
    )
    expect(sinTabla.nationalization_usd).toBe(conTabla.nationalization_usd)
    expect(sinTabla.poliza.breakdown.fob_base).toBe(30000)
  })

  it('el factor DP multiplica el valor tabla antes de la póliza', () => {
    const c = computeDealerQuote(
      quote(20, {
        dealer_price: 30000,
        table_value: 20000,
        gasoline_dp_factor: 0.8,
      }),
    )
    expect(c.poliza.breakdown.fob_base).toBe(16000)
  })

  it('manual: reemplaza a la fórmula, se suma al oficial y deja la bandera en el snapshot', () => {
    const formula = computeDealerQuote(quote(20, { dealer_price: 65000 }))
    const manual = computeDealerQuote(
      quote(20, { dealer_price: 65000, policy_manual_usd: 23000 }),
    )
    expect(manual.policy_manual).toBe(true)
    expect(manual.nationalization_usd).toBe(23000)
    expect(manual.constants_snapshot.policy_manual).toBe(true)
    expect(manual.usa_side_usd).toBe(formula.usa_side_usd)
    // La fórmula se sigue calculando: es lo que muestra «Volver a calcular».
    expect(manual.poliza.computed_cif).toBe(formula.poliza.computed_cif)
  })

  it('manual 0 es una póliza de 0, no «sin póliza manual»', () => {
    const c = computeDealerQuote(
      quote(20, { dealer_price: 65000, policy_manual_usd: 0 }),
    )
    expect(c.policy_manual).toBe(true)
    expect(c.nationalization_usd).toBe(0)
  })
})

describe('dealerQuoteRow', () => {
  const links = {
    title: 'Toyota RAV4 2024 (dealer Miami)',
    lead_id: 'lead-1',
    exchange_mode: 'blue' as const,
    show_bob: true,
    formula_version_id: 'v1',
  }

  it('preventa, sin vehículo, con contenedor y la semántica de columnas de USA', () => {
    const inputs = quote(20, {
      dealer_price: 65000,
      table_value: 48000,
      policy_manual_usd: 23000,
    })
    const row = dealerQuoteRow(inputs, computeDealerQuote(inputs), links)
    expect(row).toMatchObject({
      import_source: 'dealer',
      kind: 'preliminary',
      dealer_container: 20,
      vehicle_id: null,
      catalog_vehicle_id: null,
      office_vehicle_id: null,
      title: links.title,
      lead_id: 'lead-1',
      auction: 65000,
      fob_or_msrp: 48000,
      fees_percent: 0.1,
      computed_fees: 6500,
      computed_transfer_usa: 2860,
      crane: 1200,
      transport: 9000,
      hybrid_export_cost: 1200,
      computed_total_usd_blue: 109600,
      computed_total_usd: 110460,
      computed_total_bob: 1348078,
      participation_guarantee: 0,
      participation_guarantee_percent: 0,
      show_participation_guarantee: false,
    })
  })

  it('con póliza manual, las columnas de impuestos quedan en NULL', () => {
    const inputs = quote(20, { dealer_price: 65000, policy_manual_usd: 23000 })
    const row = dealerQuoteRow(inputs, computeDealerQuote(inputs), links)
    expect(row.computed_cif).toBeNull()
    expect(row.computed_tax_total).toBeNull()
    expect(row.computed_policy).toBeNull()
  })

  it('con póliza por fórmula, las columnas de impuestos son las del motor USA', () => {
    const inputs = quote(40, { dealer_price: 36000, table_value: 30000 })
    const computed = computeDealerQuote(inputs)
    const row = dealerQuoteRow(inputs, computed, links)
    expect(row.computed_cif).toBe(computed.poliza.computed_cif)
    expect(row.computed_tax_total).toBe(computed.poliza.computed_tax_total)
    expect(row.computed_policy).toBe(computed.poliza.computed_policy)
  })

  it('quitado el export, la columna guarda 0', () => {
    const inputs = quote(20, { dealer_price: 65000, hybrid_export_cost: null })
    expect(
      dealerQuoteRow(inputs, computeDealerQuote(inputs), links)
        .hybrid_export_cost,
    ).toBe(0)
  })
})

describe('dealerQuoteError', () => {
  const ok = quote(20, { dealer_price: 65000 })
  const links = { title: 'RAV4' }

  it('acepta una cotización completa', () => {
    expect(dealerQuoteError(ok, links)).toBeNull()
  })

  it('exige título: es lo único que identifica al vehículo', () => {
    expect(dealerQuoteError(ok, { title: '   ' })).toMatch(/título/)
    expect(dealerQuoteError(ok, {})).toMatch(/título/)
  })

  it('exige precio del dealer', () => {
    expect(dealerQuoteError({ ...ok, dealer_price: 0 }, links)).toMatch(
      /precio del dealer/,
    )
  })

  it('rechaza un contenedor que no es 20 ni 40', () => {
    expect(
      dealerQuoteError(
        { ...ok, container: 30 as unknown as DealerInputs['container'] },
        links,
      ),
    ).toMatch(/contenedor/)
  })

  it('rechaza tipos de cambio en 0', () => {
    expect(dealerQuoteError({ ...ok, blue_dollar: 0 }, links)).toMatch(
      /tipos de cambio/,
    )
  })

  it('rechaza montos negativos o no finitos', () => {
    expect(dealerQuoteError({ ...ok, crane: -1 }, links)).toMatch(/montos/)
    expect(dealerQuoteError({ ...ok, transport: Number.NaN }, links)).toMatch(
      /montos/,
    )
  })

  it('rechaza una póliza manual negativa, acepta 0 y null', () => {
    expect(dealerQuoteError({ ...ok, policy_manual_usd: -5 }, links)).toMatch(
      /póliza manual/,
    )
    expect(dealerQuoteError({ ...ok, policy_manual_usd: 0 }, links)).toBeNull()
    expect(
      dealerQuoteError({ ...ok, policy_manual_usd: null }, links),
    ).toBeNull()
  })
})
