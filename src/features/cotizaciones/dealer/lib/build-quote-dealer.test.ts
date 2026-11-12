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
  engineOfficialDollar,
  EXCHANGE_MODE_VALUES,
  type ExchangeMode,
} from '@/features/configuracion/lib/quote-settings'
import { buildDealerCardContext } from '@/features/cotizaciones/lib/card-context/dealer'
import { sumCardLines } from '@/features/cotizaciones/lib/card-lines'

import {
  computeDealerQuote,
  dealerContainerDefaults,
  dealerInputsOf,
  dealerPairError,
  dealerPairRows,
  dealerPairUpdateArgs,
  dealerQuoteError,
  dealerQuoteRow,
  defaultDealerInputs,
  defaultDealerPairInputs,
  effectiveDealerInputs,
  normalizeDealerDestination,
  resolveDealerPairInputs,
  storedDealerPriceCondition,
  type DealerInputs,
  type DealerPairInputs,
} from './build-quote-dealer'
import {
  DEALER_PAIR_PER_CONTAINER_COLUMNS,
  DEALER_PAIR_WRITTEN_SHARED_COLUMNS,
} from './dealer-pair-columns'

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

describe('Compra dealer USA — los dorados del Excel (TCO 11,84 · TCP 12,30)', () => {
  it('20 pies, dealer 65.000, póliza 23.000 → 109.600', () => {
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

  it('40 pies, dealer 36.000, póliza 14.000 → 63.460', () => {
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
  it('20 pies: transporte 9.000 y export 1.200; 40 pies: 5.300 y 600', () => {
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
  it('quitarlo en 20 pies baja exactamente 1.200 dólares: 108.400', () => {
    const c = computeDealerQuote(
      quote(20, {
        dealer_price: 65000,
        policy_manual_usd: 23000,
        vehicle_type: 'auto',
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

/**
 * El tipo de vehículo (docs: README de `cotizaciones`, «El tipo de vehículo de
 * Compra dealer USA»). Las dos parejas doradas del Excel —A: dealer 65.000 con
 * póliza manual 23.000 en 20 pies; B: dealer 36.000 con póliza manual 14.000 en
 * 40 pies— con cada tipo. Los totales se hicieron a mano, por rubro:
 *
 *   20 pies  lado EE. UU. = 65.000 + 6.500 fee + 2.860 giro + 1.200 grúa + 9.000
 *            transporte + 1.000 comisión = 85.560, más 700 de documentación
 *            (Auto, Híbrido) y 1.200 de export (sólo Híbrido); la nacionalización
 *            (23.000 al oficial) cuenta en todo menos USA → Chile.
 *   40 pies  36.000 + 3.600 + 1.584 + 1.200 + 5.300 + 1.000 = 48.684, más 700 y 600;
 *            nacionalización 14.000.
 *
 * `quote()` arranca con el export puesto (default de un contenedor): lo que prueba
 * la tabla es que el MOTOR aplica el tipo, no que el llamador ponga los campos en 0.
 */
describe('el tipo de vehículo', () => {
  type Row = [20 | 40, DealerInputs['vehicle_type'], number, number, number]
  // [contenedor, tipo, total paralelo, total nominal, total Bs]
  const casos: Row[] = [
    [20, 'hybrid', 109600, 110460, 1348078],
    [20, 'auto', 108400, 109260, 1333318],
    [20, 'moto', 107700, 108560, 1324708],
    [20, 'usa_chile', 85560, 85560, 1052388],
    [40, 'hybrid', 63460, 63984, 780563.2],
    [40, 'auto', 62860, 63384, 773183.2],
    [40, 'moto', 62160, 62684, 764573.2],
    [40, 'usa_chile', 48684, 48684, 598813.2],
  ]
  const gold = (container: 20 | 40, type: DealerInputs['vehicle_type']) =>
    quote(container, {
      vehicle_type: type,
      dealer_price: container === 20 ? 65000 : 36000,
      policy_manual_usd: container === 20 ? 23000 : 14000,
    })

  it.each(casos)(
    '%i pies, %s → paralelo %i · nominal %i · %f Bs',
    (container, type, blue, nominal, bob) => {
      const c = computeDealerQuote(gold(container, type))
      expect(c.total_usd_blue).toBe(blue)
      expect(c.total_usd).toBe(nominal)
      expect(c.total_bob).toBe(bob)
    },
  )

  it.each(casos)(
    '%i pies, %s: la fila guarda lo mismo que el motor sumó',
    (container, type, blue, nominal, bob) => {
      const inputs = gold(container, type)
      const row = dealerQuoteRow(inputs, computeDealerQuote(inputs))
      expect(row).toMatchObject({
        computed_total_usd_blue: blue,
        computed_total_usd: nominal,
        computed_total_bob: bob,
      })
      expect(row.constants_snapshot).toMatchObject({ vehicle_type: type })
    },
  )

  it('documentación: sólo Auto Gasolina e Híbrido / Eléctrico la cuentan, y la columna guarda lo efectivo', () => {
    const doc = (type: DealerInputs['vehicle_type']) => {
      const inputs = gold(20, type)
      return dealerQuoteRow(inputs, computeDealerQuote(inputs)).documentation
    }
    expect(doc('auto')).toBe(700)
    expect(doc('hybrid')).toBe(700)
    expect(doc('moto')).toBe(0)
    expect(doc('usa_chile')).toBe(0)
  })

  it('export: sólo Híbrido / Eléctrico lo cuenta; los demás quedan «sin export» en el snapshot y en la columna', () => {
    for (const type of ['auto', 'moto', 'usa_chile'] as const) {
      const inputs = gold(20, type)
      const c = computeDealerQuote(inputs)
      expect(c.hybrid_export, type).toBe(0)
      expect(c.constants_snapshot, type).toMatchObject({
        hybrid_export_removed: true,
      })
      expect(dealerQuoteRow(inputs, c).hybrid_export_cost, type).toBe(0)
    }
    const hybrid = computeDealerQuote(gold(20, 'hybrid'))
    expect(hybrid.hybrid_export).toBe(1200)
    expect(hybrid.constants_snapshot).not.toHaveProperty(
      'hybrid_export_removed',
    )
  })

  describe('USA → Chile no nacionaliza', () => {
    // Póliza por fórmula, con valor tabla: sería una nacionalización real.
    const formulaInputs = (type: DealerInputs['vehicle_type']) =>
      quote(20, {
        vehicle_type: type,
        dealer_price: 65000,
        table_value: 48000,
      })

    it('valor tabla, factor DP, GA/IVA/ICE y la póliza quedan en 0 en las columnas y en el snapshot', () => {
      const inputs = formulaInputs('usa_chile')
      const c = computeDealerQuote(inputs)
      const row = dealerQuoteRow(inputs, c)

      expect(c.nationalization_usd).toBe(0)
      expect(c.poliza.computed_tax_total).toBe(0)
      expect(c.poliza.computed_policy).toBe(0)
      expect(row).toMatchObject({
        fob_or_msrp: 0,
        // 0 y no NULL: la póliza es por fórmula (como USA → Chile en USA).
        computed_tax_ga: 0,
        computed_tax_iva: 0,
        computed_tax_ice: 0,
        computed_tax_total: 0,
        computed_policy: 0,
      })
      expect(row.constants_snapshot).toMatchObject({
        vehicle_type: 'usa_chile',
        gasoline_dp_factor: 0,
        ga_percent: 0,
        iva_percent: 0,
        ice_percent: 0,
        policy_garage_invoice: 0,
        policy_agencia: 0,
        policy_gas_and_sao: 0,
        policy_sales_invoice: 0,
        policy_storage: 0,
        nationalization_usd: 0,
      })
    })

    it('una póliza manual no manda: ni cuenta ni deja la marca en el snapshot', () => {
      const c = computeDealerQuote({
        ...formulaInputs('usa_chile'),
        policy_manual_usd: 23000,
      })
      expect(c.policy_manual).toBe(false)
      expect(c.nationalization_usd).toBe(0)
      expect(c.constants_snapshot).not.toHaveProperty('policy_manual')
    })

    it('con cualquier otro tipo el mismo valor tabla sí nacionaliza', () => {
      for (const type of ['auto', 'moto', 'hybrid'] as const) {
        const c = computeDealerQuote(formulaInputs(type))
        expect(c.nationalization_usd, type).toBeGreaterThan(0)
        expect(c.poliza.computed_tax_total, type).toBeGreaterThan(0)
      }
    })
  })

  it('Moto usa su factor DP (multiplicador de la tabla usa_moto) y es el único cambio sobre Auto salvo la documentación', () => {
    const moto = computeDealerQuote(
      quote(20, {
        vehicle_type: 'moto',
        dealer_price: 3000,
        table_value: 2000,
        gasoline_dp_factor: 20,
      }),
    )
    const auto = computeDealerQuote(
      quote(20, {
        vehicle_type: 'auto',
        dealer_price: 3000,
        table_value: 2000,
        gasoline_dp_factor: 20,
      }),
    )
    // 2.000 × 20 = 40.000 de base de la póliza, igual que Auto con ese factor.
    expect(moto.poliza.breakdown.fob_base).toBe(40000)
    expect(moto.nationalization_usd).toBe(auto.nationalization_usd)
    expect(auto.usa_side_usd - moto.usa_side_usd).toBe(700)
  })

  describe('effectiveDealerInputs', () => {
    it('no muta lo que recibe y es idempotente', () => {
      const inputs = gold(20, 'usa_chile')
      const before = JSON.stringify(inputs)
      const once = effectiveDealerInputs(inputs)
      expect(JSON.stringify(inputs)).toBe(before)
      expect(effectiveDealerInputs(once)).toEqual(once)
    })

    it('Auto e Híbrido con sus valores de siempre quedan intactos', () => {
      const auto = quote(20, { vehicle_type: 'auto', hybrid_export_cost: null })
      expect(effectiveDealerInputs(auto)).toEqual(auto)
      const hybrid = quote(20, { vehicle_type: 'hybrid' })
      expect(effectiveDealerInputs(hybrid)).toEqual(hybrid)
    })
  })

  it('un tipo que no es uno de los cuatro no se guarda', () => {
    const bad = { ...quote(20, { dealer_price: 1000 }), vehicle_type: 'bus' }
    expect(
      dealerQuoteError(bad as unknown as DealerInputs, { title: 'RAV4' }),
    ).toBe('El tipo de vehículo no es válido.')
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

describe('la pareja 20/40 pies', () => {
  const links = {
    title: 'Toyota RAV4 2024 (dealer Miami)',
    lead_id: 'lead-1',
    exchange_mode: 'blue' as const,
    show_bob: true,
    formula_version_id: 'v1',
  }
  const PAIR_ID = '11111111-1111-4111-8111-111111111111'

  /** La pareja Híbrido / Eléctrico, con el export prendido (1.200 / 600 de la v1), como en los dorados. */
  function pair(over: Partial<DealerPairInputs> = {}): DealerPairInputs {
    return {
      ...defaultDealerPairInputs(V1, RATES),
      vehicle_type: 'hybrid',
      hybrid_export_20: 1200,
      hybrid_export_40: 600,
      ...over,
    }
  }
  const rowsOf = (p: DealerPairInputs, destination: string | null = null) =>
    dealerPairRows(p, links, { pairId: PAIR_ID, destination })

  describe('los dos dorados del Excel salen de entradas distintas: cada uno es su propia pareja', () => {
    it('pareja A (dealer 65.000, póliza 23.000): el total de la de 20 pies es 109.600', () => {
      const rows = rowsOf(
        pair({ dealer_price: 65000, policy_manual_usd: 23000 }),
      )
      expect(rows[20]).toMatchObject({
        dealer_container: 20,
        transport: 9000,
        hybrid_export_cost: 1200,
        computed_total_usd_blue: 109600,
        computed_total_usd: 110460,
        computed_total_bob: 1348078,
      })
      // La de 40 pies de la MISMA pareja: 5.300 de transporte y 600 de export.
      // 83.160 al paralelo + 23.000 al oficial = 106.160; en paralelo 105.300.
      expect(rows[40]).toMatchObject({
        dealer_container: 40,
        transport: 5300,
        hybrid_export_cost: 600,
        computed_total_usd: 106160,
        computed_total_usd_blue: 105300,
      })
    })

    it('pareja B (dealer 36.000, póliza 14.000): el total de la de 40 pies es 63.460', () => {
      const rows = rowsOf(
        pair({ dealer_price: 36000, policy_manual_usd: 14000 }),
      )
      expect(rows[40]).toMatchObject({
        dealer_container: 40,
        transport: 5300,
        hybrid_export_cost: 600,
        computed_total_usd_blue: 63460,
        computed_total_usd: 63984,
        computed_total_bob: 780563.2,
      })
      // La de 20 pies de esa pareja: 54.284 + 14.000 = 68.284 (paralelo 67.760).
      expect(rows[20]).toMatchObject({
        dealer_container: 20,
        transport: 9000,
        hybrid_export_cost: 1200,
        computed_total_usd: 68284,
        computed_total_usd_blue: 67760,
      })
    })
  })

  it('cada fila es la de dealerQuoteRow de su contenedor, con la pareja y el destino', () => {
    const p = pair({ dealer_price: 65000, policy_manual_usd: 23000 })
    const rows = rowsOf(p, 'Miami')
    for (const container of [20, 40] as const) {
      const inputs = dealerInputsOf(p, container)
      expect(rows[container]).toEqual({
        ...dealerQuoteRow(inputs, computeDealerQuote(inputs), links),
        dealer_pair_id: PAIR_ID,
        dealer_destination: 'Miami',
      })
    }
  })

  it('lo compartido sale IGUAL en las dos filas y sólo difieren transporte, export y totales', () => {
    // Con póliza por fórmula: los impuestos y la póliza (compartidos) son números reales.
    const rows = rowsOf(
      pair({ dealer_price: 52000, table_value: 41000 }),
      'Houston',
    )
    expect(rows[20].computed_tax_total).toBeGreaterThan(0)
    for (const column of DEALER_PAIR_WRITTEN_SHARED_COLUMNS) {
      if (column === 'card_template_version_id') {
        continue // lo fija la action, no la función pura
      }
      const [a, b] = [rows[20], rows[40]].map(
        (r) => (r as Record<string, unknown>)[column],
      )
      expect(a, column).toEqual(b)
    }
    const differing = (Object.keys(rows[20]) as (keyof (typeof rows)[20])[])
      .filter(
        (k) => JSON.stringify(rows[20][k]) !== JSON.stringify(rows[40][k]),
      )
      .sort()
    expect(differing).toEqual(
      [...DEALER_PAIR_PER_CONTAINER_COLUMNS, 'dealer_container'].sort(),
    )
  })

  it('export apagado: las dos filas sin export y con la bandera en los dos snapshots', () => {
    const rows = rowsOf(
      pair({
        dealer_price: 65000,
        policy_manual_usd: 23000,
        vehicle_type: 'auto',
        hybrid_export_20: null,
        hybrid_export_40: null,
      }),
    )
    for (const container of [20, 40] as const) {
      expect(rows[container].hybrid_export_cost).toBe(0)
      expect(rows[container].constants_snapshot).toMatchObject({
        hybrid_export_removed: true,
      })
    }
    // Quitarlo en 20 pies baja exactamente 1.200 dólares: 108.400.
    expect(rows[20].computed_total_usd_blue).toBe(108400)
  })

  it('export prendido: cada celda se edita por separado y el snapshot no lleva la bandera', () => {
    const rows = rowsOf(
      pair({
        dealer_price: 65000,
        hybrid_export_20: 1500,
        hybrid_export_40: 650,
      }),
    )
    expect(rows[20].hybrid_export_cost).toBe(1500)
    expect(rows[40].hybrid_export_cost).toBe(650)
    expect(rows[20].constants_snapshot).not.toHaveProperty(
      'hybrid_export_removed',
    )
  })

  it('dealerInputsOf baja la pareja al motor de cada contenedor', () => {
    const p = pair({ transport_20: 9600, transport_40: 5800 })
    expect(dealerInputsOf(p, 20)).toMatchObject({
      container: 20,
      transport: 9600,
      hybrid_export_cost: 1200,
    })
    expect(dealerInputsOf(p, 40)).toMatchObject({
      container: 40,
      transport: 5800,
      hybrid_export_cost: 600,
    })
    // Lo compartido es el mismo objeto de valores, y no se cuela ninguna celda por contenedor.
    expect(dealerInputsOf(p, 20)).not.toHaveProperty('transport_20')
  })

  it('los defaults de la pareja: transporte de cada contenedor y export apagado', () => {
    const d = defaultDealerPairInputs(V1, RATES)
    expect(d).toMatchObject({
      transport_20: 9000,
      transport_40: 5300,
      hybrid_export_20: null,
      hybrid_export_40: null,
      fees_percent: 0.1,
    })
    expect(d).not.toHaveProperty('container')
  })

  describe('dealerPairUpdateArgs (los dos jsonb del RPC)', () => {
    const rows = rowsOf(
      pair({ dealer_price: 65000, policy_manual_usd: 23000 }),
      'Miami',
    )
    const args = dealerPairUpdateArgs(rows, { cardTemplateVersionId: 'tpl-1' })

    it('las claves son EXACTAMENTE las de las constantes (el RPC rechaza otra cosa con 22023)', () => {
      expect(Object.keys(args.shared).sort()).toEqual(
        [...DEALER_PAIR_WRITTEN_SHARED_COLUMNS].sort(),
      )
      expect(Object.keys(args.perContainer).sort()).toEqual(['20', '40'])
      for (const c of ['20', '40'] as const) {
        expect(Object.keys(args.perContainer[c]).sort()).toEqual(
          [...DEALER_PAIR_PER_CONTAINER_COLUMNS].sort(),
        )
      }
    })

    it('lleva los valores de cada fila, la plantilla y el destino; lo ausente viaja null, nunca omitido', () => {
      expect(args.shared).toMatchObject({
        title: links.title,
        auction: 65000,
        card_template_version_id: 'tpl-1',
        dealer_destination: 'Miami',
        // Con póliza manual los impuestos son NULL: tienen que llegar como null.
        computed_cif: null,
        special_usa_account: null,
      })
      expect(args.perContainer['20']).toMatchObject({
        transport: 9000,
        computed_total_usd_blue: 109600,
      })
      expect(args.perContainer['40']).toMatchObject({
        transport: 5300,
        hybrid_export_cost: 600,
      })
      // Sobrevive a JSON: ninguna clave desaparece.
      const wire = JSON.parse(JSON.stringify(args)) as typeof args
      expect(Object.keys(wire.shared).length).toBe(
        DEALER_PAIR_WRITTEN_SHARED_COLUMNS.length,
      )
    })

    it('sin plantilla publicada, card_template_version_id viaja null', () => {
      expect(
        dealerPairUpdateArgs(rows, { cardTemplateVersionId: null }).shared
          .card_template_version_id,
      ).toBeNull()
    })
  })

  describe('dealerPairError', () => {
    const ok = pair({ dealer_price: 65000 })

    it('acepta una pareja completa, con o sin destino', () => {
      expect(dealerPairError(ok, links, null)).toBeNull()
      expect(dealerPairError(ok, links, 'Miami')).toBeNull()
    })

    it('valida cada contenedor: un transporte negativo en 40 pies se rechaza', () => {
      expect(dealerPairError({ ...ok, transport_40: -1 }, links, null)).toMatch(
        /montos/,
      )
      expect(dealerPairError({ ...ok, transport_20: -1 }, links, null)).toMatch(
        /montos/,
      )
    })

    it('el export es uno solo: una celda con valor y la otra apagada se rechaza', () => {
      expect(
        dealerPairError({ ...ok, hybrid_export_40: null }, links, null),
      ).toMatch(/uno solo/)
      expect(
        dealerPairError(
          { ...ok, hybrid_export_20: null, hybrid_export_40: null },
          links,
          null,
        ),
      ).toBeNull()
    })

    it('hereda las reglas de una dealer: título, precio del dealer', () => {
      expect(dealerPairError(ok, { title: ' ' }, null)).toMatch(/título/)
      expect(dealerPairError({ ...ok, dealer_price: 0 }, links, null)).toMatch(
        /precio del dealer/,
      )
    })

    it('acota el largo del destino', () => {
      expect(dealerPairError(ok, links, 'x'.repeat(120))).toBeNull()
      expect(dealerPairError(ok, links, 'x'.repeat(121))).toMatch(/destino/)
    })
  })

  describe('resolveDealerPairInputs (los defaults con el prefill por encima)', () => {
    it('sin prefill son los defaults de la pareja, con el export apagado', () => {
      expect(resolveDealerPairInputs(V1, RATES, undefined)).toEqual(
        defaultDealerPairInputs(V1, RATES),
      )
    })

    it('lo que trae el prefill pisa al default; lo que no, queda en el de la fórmula', () => {
      const p = resolveDealerPairInputs(V1, RATES, {
        dealer_price: 65000,
        transport_40: 5800,
      })
      expect(p).toMatchObject({
        dealer_price: 65000,
        transport_40: 5800,
        transport_20: 9000,
        crane: 1200,
      })
    })

    it('el switch es uno solo: con el export de UNA celda, la otra toma el default de su contenedor', () => {
      expect(
        resolveDealerPairInputs(V1, RATES, { hybrid_export_40: 650 }),
      ).toMatchObject({ hybrid_export_20: 1200, hybrid_export_40: 650 })
      expect(
        resolveDealerPairInputs(V1, RATES, { hybrid_export_20: 1500 }),
      ).toMatchObject({ hybrid_export_20: 1500, hybrid_export_40: 600 })
    })

    it('quitado (null en las dos) o sin ninguna celda, sigue apagado', () => {
      expect(
        resolveDealerPairInputs(V1, RATES, {
          hybrid_export_20: null,
          hybrid_export_40: null,
        }),
      ).toMatchObject({ hybrid_export_20: null, hybrid_export_40: null })
      expect(
        resolveDealerPairInputs(V1, RATES, { dealer_price: 1 }),
      ).toMatchObject({ hybrid_export_20: null, hybrid_export_40: null })
    })
  })

  it('normalizeDealerDestination: sin espacios sobrantes y vacío = null', () => {
    expect(normalizeDealerDestination('  Miami ')).toBe('Miami')
    expect(normalizeDealerDestination('   ')).toBeNull()
    expect(normalizeDealerDestination('')).toBeNull()
    expect(normalizeDealerDestination(null)).toBeNull()
    expect(normalizeDealerDestination(undefined)).toBeNull()
  })
})

describe('la condición del precio de la ficha (nuevo / usado, D5)', () => {
  const FICHA = '22222222-2222-4222-8222-222222222222'
  const PAIR_ID = '33333333-3333-4333-8333-333333333333'
  const inputs = quote(20, { dealer_price: 38000 })
  const snapOf = (links: Parameters<typeof dealerQuoteRow>[2]) =>
    dealerQuoteRow(inputs, computeDealerQuote(inputs), links)
      .constants_snapshot as Record<string, unknown>

  it('con ficha, va al snapshot; lo demás del snapshot no cambia', () => {
    const without = snapOf({ title: 'RAV4', dealer_vehicle_id: FICHA })
    const withUsed = snapOf({
      title: 'RAV4',
      dealer_vehicle_id: FICHA,
      dealer_price_condition: 'used',
    })
    expect(withUsed['dealer_price_condition']).toBe('used')
    expect(without).not.toHaveProperty('dealer_price_condition')
    const { dealer_price_condition: _c, ...rest } = withUsed
    expect(rest).toEqual(without)
  })

  it('sin ficha no se guarda: dice qué precio de la ficha se usó, y no hay ficha', () => {
    expect(
      snapOf({ title: 'RAV4', dealer_price_condition: 'new' }),
    ).not.toHaveProperty('dealer_price_condition')
  })

  it('la pareja la lleva igual en las dos filas, y viaja en el snapshot compartido del RPC', () => {
    const rows = dealerPairRows(
      defaultDealerPairInputs(V1, RATES),
      {
        title: 'RAV4',
        dealer_vehicle_id: FICHA,
        dealer_price_condition: 'used',
      },
      { pairId: PAIR_ID, destination: null },
    )
    expect(rows[20].constants_snapshot).toEqual(rows[40].constants_snapshot)
    const args = dealerPairUpdateArgs(rows, { cardTemplateVersionId: null })
    expect(
      (args.shared['constants_snapshot'] as Record<string, unknown>)[
        'dealer_price_condition'
      ],
    ).toBe('used')
  })

  it('storedDealerPriceCondition lee la guardada; una cotización vieja (o un valor raro) no tiene', () => {
    expect(
      storedDealerPriceCondition({
        constants_snapshot: { dealer_price_condition: 'new' },
      }),
    ).toBe('new')
    expect(
      storedDealerPriceCondition({
        constants_snapshot: { vehicle_type: 'auto' },
      }),
    ).toBeNull()
    expect(storedDealerPriceCondition({ constants_snapshot: null })).toBeNull()
    expect(
      storedDealerPriceCondition({
        constants_snapshot: { dealer_price_condition: 'Usado' },
      }),
    ).toBeNull()
  })

  it('dealerQuoteError rechaza una condición que no es nuevo ni usado; null pasa', () => {
    expect(
      dealerQuoteError(inputs, {
        title: 'RAV4',
        dealer_price_condition: 'casi nuevo' as never,
      }),
    ).toContain('nuevo o usado')
    expect(
      dealerQuoteError(inputs, { title: 'RAV4', dealer_price_condition: null }),
    ).toBeNull()
  })
})

/**
 * Unificado: el motor ve oficial = paralelo (`engineOfficialDollar`, que el
 * cotizador aplica a `pairInputs` antes de calcular, de la tarjeta y de guardar),
 * así que el total es la suma de las líneas de la «Vista previa» y el Bs es esa
 * suma × paralelo. Oficial, Paralelo y Ambos siguen mandando el oficial real.
 * Se prueba la composición helper + motor + tarjeta; el cableado del hook lo
 * cubre `e2e/cotizacion-unificado-suma.spec.ts`.
 */
describe('Compra dealer USA — modo Unificado', () => {
  function engineOf(
    container: 20 | 40,
    mode: ExchangeMode,
    over: Partial<DealerInputs> = {},
  ) {
    const typed = quote(container, over)
    const inputs = {
      ...typed,
      official_dollar: engineOfficialDollar(mode, typed),
    }
    return { inputs, computed: computeDealerQuote(inputs) }
  }

  /** La suma de las líneas que la tarjeta muestra, cada una a dólar entero. */
  function sumOfCardLines(
    inputs: DealerInputs,
    computed: ReturnType<typeof computeDealerQuote>,
    mode: ExchangeMode,
  ) {
    const ctx = buildDealerCardContext({
      date: '',
      title: 'RAV4',
      asesor: 'Test',
      container: inputs.container,
      dealerPrice: inputs.dealer_price,
      fees: computed.fees,
      transferPercent: inputs.transfer_percent,
      transferUsa: computed.transfer,
      crane: inputs.crane,
      transport: inputs.transport,
      vehicleType: inputs.vehicle_type,
      hybridExportCost: computed.hybrid_export,
      commission: inputs.commission,
      documentation: inputs.documentation,
      nationalization: computed.nationalization_usd,
      blueDollar: inputs.blue_dollar,
      officialDollar: inputs.official_dollar,
      totalUsdBlue: computed.total_usd_blue,
      totalUsdNominal: computed.total_usd,
      totalBob: computed.total_bob,
      exchangeMode: mode,
    })
    return {
      ctx,
      sum: sumCardLines([
        ctx.dealer_price,
        ctx.fees,
        ctx.transfer_usa,
        ctx.crane,
        ctx.show_hybrid_export ? ctx.hybrid_export_cost : 0,
        ctx.transport,
        ctx.commission,
        ctx.documentation,
        ctx.nationalization,
      ]),
    }
  }

  it('20 pies, dealer 65.000, póliza 23.000: 110.460 en USD y 1.358.658 Bs (antes 109.600 y 1.348.078)', () => {
    const before = engineOf(20, 'blue', {
      dealer_price: 65000,
      policy_manual_usd: 23000,
    }).computed
    expect(before.total_usd_blue).toBe(109600)
    expect(before.total_bob).toBe(1348078)

    const { inputs, computed } = engineOf(20, 'unified', {
      dealer_price: 65000,
      policy_manual_usd: 23000,
    })
    expect(inputs.official_dollar).toBe(12.3)
    expect(computed.total_usd_blue).toBe(110460)
    expect(computed.total_usd).toBe(110460)
    expect(computed.total_bob).toBe(1358658)
  })

  it('40 pies, dealer 36.000, póliza 14.000: 63.984 en USD (antes 63.460)', () => {
    const { computed } = engineOf(40, 'unified', {
      dealer_price: 36000,
      policy_manual_usd: 14000,
    })
    expect(computed.total_usd_blue).toBe(63984)
    expect(computed.total_usd).toBe(63984)
    expect(computed.total_bob).toBe(787003.2)
  })

  it.each([20, 40] as const)(
    '%s pies: USD = suma de las líneas de la tarjeta y Bs = suma × paralelo',
    (container) => {
      // Con montos de líneas enteras; el redondeo de líneas con centavos lo fija
      // el bloque «el total es la suma de las líneas» de más abajo.
      const { inputs, computed } = engineOf(container, 'unified', {
        dealer_price: 65000,
        policy_manual_usd: 23000,
      })
      const { ctx, sum } = sumOfCardLines(inputs, computed, 'unified')
      expect(ctx.total_usd_display).toBe(sum)
      expect(computed.total_usd_blue).toBe(sum)
      expect(computed.total_bob).toBeCloseTo(sum * 12.3, 2)
    },
  )

  it('con la póliza por fórmula también suma', () => {
    const { inputs, computed } = engineOf(20, 'unified', {
      dealer_price: 30000,
      table_value: 30000,
    })
    const { sum } = sumOfCardLines(inputs, computed, 'unified')
    // Fees, transferencia y nacionalización con centavos: igualdad exacta, porque
    // el total suma las mismas líneas redondeadas que la tarjeta.
    expect(computed.total_usd_blue).toBe(sum)
    expect(computed.total_usd).toBe(sum)
  })

  it('Oficial, Paralelo y Ambos no se mueven: el oficial real llega al motor', () => {
    for (const mode of EXCHANGE_MODE_VALUES.filter((m) => m !== 'unified')) {
      const { inputs, computed } = engineOf(20, mode, {
        dealer_price: 65000,
        policy_manual_usd: 23000,
      })
      expect(inputs.official_dollar).toBe(11.84)
      expect(computed.total_usd_blue).toBe(109600)
      expect(computed.total_usd).toBe(110460)
      expect(computed.total_bob).toBe(1348078)
    }
  })

  it('la pareja 20/40 conserva un único official_dollar compartido', () => {
    const pair = defaultDealerPairInputs(V1, RATES)
    const unified = {
      ...pair,
      official_dollar: engineOfficialDollar('unified', pair),
    }
    const rows = dealerPairRows(
      unified,
      { title: 'RAV4', exchange_mode: 'unified' },
      { pairId: 'pair-unificado', destination: null },
    )
    expect(rows[20].official_dollar).toBe(12.3)
    expect(rows[40].official_dollar).toBe(12.3)
    expect(rows[20].blue_dollar).toBe(12.3)
  })
})

/**
 * El total es la suma de las líneas tal como las muestra la tarjeta (cada una a
 * dólar entero, `card-lines.ts`), en los cuatro modos de tipo de cambio
 * (docs/DECISIONES.md, 2026-11-11). Antes el motor sumaba los valores exactos y
 * redondeaba el total: con precio 1.004, fees 10 % y transferencia 4 % la
 * tarjeta mostraba 1.004 + 100 + 44 = 1.148 y el total salía 1.149.
 */
describe('Compra dealer USA — el total es la suma de las líneas redondeadas', () => {
  const MODES = ['official', 'blue', 'unified', 'both'] as const

  function render(mode: ExchangeMode, over: Partial<DealerInputs>) {
    const typed = quote(20, over)
    const inputs = {
      ...typed,
      official_dollar: engineOfficialDollar(mode, typed),
    }
    const c = computeDealerQuote(inputs)
    const ctx = buildDealerCardContext({
      date: '',
      title: 'RAV4',
      asesor: 'Test',
      container: inputs.container,
      dealerPrice: inputs.dealer_price,
      fees: c.fees,
      transferPercent: inputs.transfer_percent,
      transferUsa: c.transfer,
      crane: inputs.crane,
      transport: inputs.transport,
      vehicleType: inputs.vehicle_type,
      hybridExportCost: c.hybrid_export,
      commission: inputs.commission,
      documentation: inputs.documentation,
      nationalization: c.nationalization_usd,
      blueDollar: inputs.blue_dollar,
      officialDollar: inputs.official_dollar,
      totalUsdBlue: c.total_usd_blue,
      totalUsdNominal: c.total_usd,
      totalBob: c.total_bob,
      exchangeMode: mode,
    })
    const sum = sumCardLines([
      ctx.dealer_price,
      ctx.fees,
      ctx.transfer_usa,
      ctx.crane,
      ctx.show_hybrid_export ? ctx.hybrid_export_cost : 0,
      ctx.transport,
      ctx.commission,
      ctx.documentation,
      ctx.nationalization,
    ])
    return { inputs, c, ctx, sum }
  }

  // Solo precio, fees y transferencia; nacionalización manual en 0.
  const BARE: Partial<DealerInputs> = {
    dealer_price: 1004,
    fees_percent: 0.1,
    transfer_percent: 0.04,
    crane: 0,
    transport: 0,
    commission: 0,
    documentation: 0,
    hybrid_export_cost: null,
    policy_manual_usd: 0,
  }

  it.each(MODES)(
    'caso 1.004 en %s: 1.004 + 100 + 44 = 1.148 (antes 1.149)',
    (mode) => {
      const { c, ctx, sum } = render(mode, BARE)
      expect(c.fees).toBe(100.4)
      expect(c.transfer).toBe(44.18)
      expect(sum).toBe(1148)
      expect(c.total_usd).toBe(1148)
      expect(c.total_usd_blue).toBe(1148)
      expect(c.usa_side_usd).toBe(1148)
      expect(ctx.total_usd_display).toBe(1148)
      // Sin nacionalización el oficial no interviene: Bs = suma × paralelo.
      expect(c.total_bob).toBe(Math.round(1148 * 12.3 * 100) / 100)
      // La cuenta anterior (suma exacta y Math.round al final) daba 1.149.
      expect(Math.round(1004 + 100.4 + 44.176)).toBe(1149)
    },
  )

  // Póliza por fórmula sobre un valor tabla: la nacionalización lleva centavos.
  const WITH_NAT: Partial<DealerInputs> = {
    dealer_price: 1004,
    table_value: 30000,
    fees_percent: 0.1,
    transfer_percent: 0.04,
  }

  it.each(MODES)(
    'con nacionalización a centavos en %s: el total es la suma de lo que muestra la tarjeta',
    (mode) => {
      const { inputs, c, ctx, sum } = render(mode, WITH_NAT)
      expect(Number.isInteger(c.nationalization_usd)).toBe(false)
      // El total nominal es siempre la suma de las filas redondeadas.
      expect(c.total_usd).toBe(sum)
      const nat = Math.round(c.nationalization_usd)
      expect(c.total_usd).toBe(c.usa_side_usd + nat)
      // Los Bs salen de esas mismas líneas, cada lado a su tasa.
      expect(c.total_bob).toBe(
        Math.round(
          (c.usa_side_usd * inputs.blue_dollar + nat * inputs.official_dollar) *
            100,
        ) / 100,
      )
      if (mode === 'official') {
        expect(ctx.total_usd_display).toBe(sum)
      } else if (mode === 'unified') {
        // Un solo dólar: USD = suma y Bs = suma × paralelo.
        expect(ctx.total_usd_display).toBe(sum)
        expect(c.total_bob).toBe(
          Math.round(sum * inputs.blue_dollar * 100) / 100,
        )
      } else {
        // Paralelo y Ambos: la nacionalización va al oficial y el total se
        // expresa en paralelo (Bs / paralelo, a dólar entero).
        expect(ctx.total_usd_display).toBe(
          Math.round(c.total_bob / inputs.blue_dollar),
        )
      }
    },
  )
})
