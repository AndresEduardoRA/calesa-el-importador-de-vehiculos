import { describe, expect, it } from 'vitest'
import {
  buildAppraisalAmounts,
  type BuildAmountsOpts,
} from '@/features/cotizaciones/lib/quote-appraisal-amounts'
import {
  sumTramosBob,
  sumTramosUsd,
} from '@/features/share/lib/quote-appraisal-amounts'
import {
  computeQuote,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import { snapNum } from '@/features/cotizaciones/list/components/quote-item/utils'
import { chinaNominalTotalUsd } from '@/features/cotizaciones/china/lib/build-quote-china'
import type { QuoteDetail } from '@/features/cotizaciones/types'

const BLUE = 12.6
const OFFICIAL = 12.26
const CUSTOMS = 7.2

const OPTS: BuildAmountsOpts = { exchangeMode: 'both' }

/**
 * Los insumos del prototipo del Informe de Avalúo, para
 * poder contrastar la derivación contra el número que el prototipo publica.
 */
const PROTOTYPE_INPUTS: QuoteInputs = {
  auction: 32900,
  crane: 1350,
  transport: 3700,
  fob_or_msrp: 41610,
  hybrid_export_cost: 0,
  special_usa_account_enabled: true,
  special_usa_account: 1000,
  commission: 500,
  documentation: 700,
  blue_dollar: BLUE,
  official_dollar: OFFICIAL,
  customs_dollar: CUSTOMS,
  fees_percent: 0.13,
  transfer_percent: 0.04,
  gasoline_dp_factor: 0.8,
  sure_percent: 0.02,
  flete: 900,
  gto_pto: 35,
  gto_garage: 200,
  utility: 20,
  ga_percent: 0.05,
  iva_percent: 0.1494,
  ice_percent: 0.15,
  policy_garage_invoice: 100,
  policy_agencia: 150,
  policy_gas_and_sao: 70,
  policy_sales_invoice: 300,
  policy_storage: 160,
  participation_guarantee_percent: 0.15,
}

function baseQuote(overrides: Partial<QuoteDetail> = {}): QuoteDetail {
  return {
    id: 'quote-1',
    created_at: '2026-09-02T12:00:00.000Z',
    created_by: 'advisor-1',
    auction: 0,
    fob_or_msrp: 0,
    crane: 0,
    transport: 0,
    commission: 0,
    documentation: 0,
    discount_usd: null,
    hybrid_export_cost: 0,
    special_usa_account_enabled: null,
    special_usa_account: null,
    blue_dollar: BLUE,
    official_dollar: OFFICIAL,
    customs_dollar: CUSTOMS,
    fees_percent: 0,
    transfer_percent: 0,
    computed_fees: null,
    computed_transfer_usa: null,
    computed_cif: null,
    computed_tax_ga: null,
    computed_tax_iva: null,
    computed_tax_ice: null,
    computed_tax_total: null,
    computed_policy: null,
    computed_total_usd: 0,
    computed_total_bob: 0,
    computed_total_usd_blue: 0,
    computed_total_unified: null,
    unified_dollar: 0,
    participation_guarantee: 0,
    show_participation_guarantee: false,
    favorites_count: 0,
    reports_count: 0,
    constants_snapshot: null,
    import_source: 'usa',
    china_snapshot: null,
    catalog_vehicle_id: null,
    office_vehicle_id: null,
    card_template_version_id: null,
    status: 'active',
    kind: 'final',
    reference_url: null,
    title: '2026 Toyota Tacoma TRD Sport',
    invoice_number: null,
    invoice_url: null,
    invoice_amount_usd: null,
    invoice_date: null,
    exchange_mode: 'both',
    show_bob: true,
    vehicle: null,
    lead: null,
    creator: { handle: 'dbustos', full_name: 'David Bustos' },
    participation_guarantee_percent: 0,
    formula_version_id: null,
    reported_by: null,
    reported_at: null,
    report_reason: null,
    reporter: null,
    office: null,
    ...overrides,
  }
}

/** Una cotización USA armada con el motor real, para que nada quede a mano. */
function usaQuote(inputs: QuoteInputs = PROTOTYPE_INPUTS): QuoteDetail {
  const c = computeQuote(inputs)
  return baseQuote({
    auction: inputs.auction,
    fob_or_msrp: inputs.fob_or_msrp,
    crane: inputs.crane,
    transport: inputs.transport,
    commission: inputs.commission,
    documentation: inputs.documentation,
    hybrid_export_cost: inputs.hybrid_export_cost,
    special_usa_account_enabled: inputs.special_usa_account_enabled ?? null,
    special_usa_account: inputs.special_usa_account ?? null,
    blue_dollar: inputs.blue_dollar,
    official_dollar: inputs.official_dollar,
    computed_fees: c.computed_fees,
    computed_transfer_usa: c.computed_transfer_usa,
    computed_cif: c.computed_cif,
    computed_tax_ga: c.computed_tax_ga,
    computed_tax_iva: c.computed_tax_iva,
    computed_tax_ice: c.computed_tax_ice,
    computed_tax_total: c.computed_tax_total,
    computed_policy: c.computed_policy,
    computed_total_usd: c.computed_total_usd,
    computed_total_bob: c.computed_total_bob,
    computed_total_usd_blue: c.computed_total_usd_blue,
    participation_guarantee: c.computed_participation_guarantee,
    show_participation_guarantee: true,
    constants_snapshot: c.constants_snapshot,
  })
}

function chinaQuote(overrides: Record<string, unknown> = {}): QuoteDetail {
  const purchase = 27500
  const origin = 800 + 1132 + 1000 + 1500 + 600 + 700
  const policyUsd = 9800
  const totalBob =
    Math.round((purchase * BLUE + origin * BLUE + policyUsd * OFFICIAL) * 100) /
    100
  const totalUsd = Math.round((totalBob / BLUE) * 100) / 100
  return baseQuote({
    import_source: 'china',
    china_snapshot: {
      purchase_china: purchase,
      export_docs: 800,
      transfer: 1132,
      crane: 1000,
      transport: 1500,
      logistics_commission: 600,
      entry_docs: 700,
      policy_usd: policyUsd,
      tc_paralelo: BLUE,
      tc_oficial: OFFICIAL,
      total_usd: totalUsd,
      total_bob: totalBob,
      constants_used: {
        quote_china_ga_percent: 0.05,
        quote_china_iva_percent: 0.1494,
        quote_china_ice_percent: 0.15,
      },
      ...overrides,
    },
    computed_total_usd: totalUsd,
    computed_total_bob: totalBob,
  })
}

function officeQuote(agreed: number, discount: number): QuoteDetail {
  const totalUsd = Math.round((agreed - discount) * 100) / 100
  return baseQuote({
    import_source: 'office',
    fob_or_msrp: agreed,
    discount_usd: discount,
    computed_total_usd: totalUsd,
    computed_total_bob: Math.round(totalUsd * BLUE * 100) / 100,
  })
}

describe('buildAppraisalAmounts — la suma de los tramos es el total', () => {
  it('USA: los tramos suman exactamente `computed_total_usd`', () => {
    const quote = usaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
    expect(a.totalUsd).toBe(quote.computed_total_usd)
  })

  it('USA: los tramos suman exactamente `computed_total_bob`, con la conversión mixta', () => {
    const quote = usaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    expect(sumTramosBob(a.tramos)).toBe(a.totalBob)
    expect(a.totalBob).toBe(quote.computed_total_bob)
  })

  it('China: los tramos suman exactamente el total, pese a que su USD no es una suma', () => {
    const quote = chinaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
    expect(sumTramosBob(a.tramos)).toBe(a.totalBob)
  })

  it('China en modo "official": usdBasis pasa a nominal y los tramos suman el total oficial, no el paralelo', () => {
    const quote = chinaQuote()
    const a = buildAppraisalAmounts(quote, { exchangeMode: 'official' })
    expect(a.usdBasis).toBe('nominal')
    expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
    // El total oficial (nominal) es purchase + origen + policy_usd — distinto
    // del paralelo guardado en el snapshot, salvo que tc_oficial === tc_paralelo.
    const nominal = chinaNominalTotalUsd(quote.china_snapshot)
    expect(a.totalUsd).toBeCloseTo(nominal, 1)
    expect(a.totalUsd).not.toBe(snapNum(quote.china_snapshot, 'total_usd'))
    // El Bs no se mueve con el modo: sigue siendo el mismo total guardado.
    expect(a.totalBob).toBe(snapNum(quote.china_snapshot, 'total_bob'))
  })

  it('Oficina: el tramo único es el total', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 500), OPTS)
    expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
    expect(a.totalUsd).toBe(17500)
  })

  it('el residuo absorbido es de centavos, no de dólares, en las dos monedas', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    expect(Math.abs(a.residualUsd)).toBeLessThanOrEqual(0.05)
    // El de Bs se reporta aparte: la conversión mixta lo produce por su cuenta,
    // porque el motor arma `computed_total_bob` desde montos sin redondear.
    expect(Math.abs(a.residualBob)).toBeLessThanOrEqual(0.05)
  })
})

describe('buildAppraisalAmounts — los porcentajes suman 100', () => {
  it('USA', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    expect(a.tramos.reduce((s, t) => s + t.percent, 0)).toBe(100)
  })

  it('China', () => {
    const a = buildAppraisalAmounts(chinaQuote(), OPTS)
    expect(a.tramos.reduce((s, t) => s + t.percent, 0)).toBe(100)
  })

  it('Oficina, con un solo tramo, da 100 sin repartir nada', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 0), OPTS)
    expect(a.tramos).toHaveLength(1)
    expect(a.tramos[0]?.percent).toBe(100)
  })

  it('suman 100 aunque un tramo redondee a 0 por ser diminuto', () => {
    const a = buildAppraisalAmounts(
      usaQuote({
        ...PROTOTYPE_INPUTS,
        policy_garage_invoice: 1,
        policy_agencia: 0,
        policy_gas_and_sao: 0,
        policy_sales_invoice: 0,
        policy_storage: 0,
      }),
      OPTS,
    )
    expect(a.tramos.find((t) => t.key === 'poliza')?.percent).toBe(0)
    expect(a.tramos.reduce((s, t) => s + t.percent, 0)).toBe(100)
  })

  it('suman 100 en repartos arbitrarios (property test)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const a = buildAppraisalAmounts(
        usaQuote({
          ...PROTOTYPE_INPUTS,
          auction: 1000 * seed,
          crane: 37 * seed,
          transport: 91 * seed,
          commission: 13 * seed,
          flete: 7 * seed,
        }),
        OPTS,
      )
      expect(a.tramos.reduce((s, t) => s + t.percent, 0)).toBe(100)
      expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
    }
  })
})

describe('buildAppraisalAmounts — un origen sin total oficial separado', () => {
  it('China declara su dólar como equivalente al paralelo, no inventa un total oficial', () => {
    const quote = chinaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    expect(a.usdBasis).toBe('parallel-equivalent')
    expect(a.totalUsd).toBe(quote.computed_total_usd)
  })

  it('el tramo al oficial de China vale menos en USD que su monto nominal', () => {
    const a = buildAppraisalAmounts(chinaQuote(), OPTS)
    const poliza = a.tramos.find((t) => t.key === 'poliza')
    // 9800 nominales, reexpresados a paralelo: 9800 × 12.26 / 12.6.
    expect(poliza?.amountUsd).toBeLessThan(9800)
    expect(poliza?.amountBob).toBeCloseTo(9800 * OFFICIAL, 2)
  })

  it('USA sí es nominal: el total es la suma de dólares tal cual', () => {
    expect(buildAppraisalAmounts(usaQuote(), OPTS).usdBasis).toBe('nominal')
  })

  it('Oficina produce un solo total y ningún segundo total oficial', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 0), OPTS)
    expect(a.usdBasis).toBe('nominal')
    expect(a.totalUsd).toBe(18000)
  })

  it('Oficina en modo oficial convierte el tramo al oficial, sin cambiar el USD', () => {
    const quote = officeQuote(18000, 0)
    const a = buildAppraisalAmounts(quote, { exchangeMode: 'official' })
    expect(a.tramos[0]?.rateBasis).toBe('official')
    expect(a.totalUsd).toBe(18000)
    expect(a.totalBob).toBe(18000 * OFFICIAL)
  })
})

describe('buildAppraisalAmounts — modo aduanero', () => {
  it('USA reexpresa el total Bs al aduanero sin cambiar los tramos oficial/paralelo', () => {
    const quote = usaQuote()
    const a = buildAppraisalAmounts(quote, { exchangeMode: 'customs' })
    expect(a.usdBasis).toBe('customs-equivalent')
    expect(a.totalUsd).toBe(
      Math.round(((quote.computed_total_bob ?? 0) / CUSTOMS) * 100) / 100,
    )
    expect(a.totalBob).toBe(quote.computed_total_bob)
    expect(new Set(a.tramos.map((t) => t.rateBasis))).toEqual(
      new Set(['parallel', 'official']),
    )
  })

  it('China conserva el total Bs y las bases de los tramos', () => {
    const quote = chinaQuote()
    const a = buildAppraisalAmounts(quote, { exchangeMode: 'customs' })
    expect(a.usdBasis).toBe('customs-equivalent')
    expect(a.totalUsd).toBe(
      Math.round((snapNum(quote.china_snapshot, 'total_bob') / CUSTOMS) * 100) /
        100,
    )
    expect(a.totalBob).toBe(snapNum(quote.china_snapshot, 'total_bob'))
    expect(new Set(a.tramos.map((t) => t.rateBasis))).toEqual(
      new Set(['parallel', 'official']),
    )
  })

  it('Oficina mantiene el precio cerrado y convierte su Bs al aduanero', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 500), {
      exchangeMode: 'customs',
    })
    expect(a.usdBasis).toBe('nominal')
    expect(a.totalUsd).toBe(17500)
    expect(a.totalBob).toBe(17500 * CUSTOMS)
    expect(a.tramos[0]?.rateBasis).toBe('customs')
  })
})

describe('buildAppraisalAmounts — la garantía de participación va aparte', () => {
  it('no está entre los tramos', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    expect(a.aside?.asideUsd).toBeGreaterThan(0)
    expect(a.tramos.some((t) => t.label === a.aside?.label)).toBe(false)
  })

  it('el total es idéntico con y sin garantía', () => {
    const conGarantia = buildAppraisalAmounts(usaQuote(), OPTS)
    const sinGarantia = buildAppraisalAmounts(
      usaQuote({ ...PROTOTYPE_INPUTS, participation_guarantee_percent: 0 }),
      OPTS,
    )
    expect(sinGarantia.aside).toBeNull()
    expect(sinGarantia.totalUsd).toBe(conGarantia.totalUsd)
    expect(sinGarantia.totalBob).toBe(conGarantia.totalBob)
  })

  it('vale el 15% del remate y no aparece en ninguna suma de tramos', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    expect(a.aside?.asideUsd).toBe(4935)
    expect(sumTramosUsd(a.tramos)).toBe(a.totalUsd)
  })

  // El bloqueo fuerte es de TIPOS, no de este test: el monto se llama
  // `asideUsd` y no `amountUsd`, así que meter el aside en `tramos` deja de
  // compilar en vez de sumar de más. Que este archivo compile es parte de la
  // garantía.
  it('China y Oficina no declaran garantía', () => {
    expect(buildAppraisalAmounts(chinaQuote(), OPTS).aside).toBeNull()
    expect(buildAppraisalAmounts(officeQuote(1000, 0), OPTS).aside).toBeNull()
  })
})

describe('buildAppraisalAmounts — el CIF no es un tramo', () => {
  it('el flete y los gastos viven en la base imponible, no en la barra', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    const labels = a.taxBase?.parts.map((p) => p.label) ?? []
    expect(labels).toContain('Flete marítimo')
    expect(labels).toContain('Gastos de puerto')
    expect(labels).toContain('Gastos de garaje')
    expect(labels).toContain('Utilidad')
    expect(a.tramos.map((t) => t.key)).toEqual([
      'compra',
      'usa',
      'impuestos',
      'poliza',
    ])
  })

  it('ningún tramo contiene el flete ni la utilidad', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    const enTramos = a.tramos.flatMap((t) => t.items.map((i) => i.label))
    expect(enTramos).not.toContain('Flete marítimo')
    expect(enTramos).not.toContain('Gastos de puerto')
    expect(enTramos).not.toContain('Gastos de garaje')
    expect(enTramos).not.toContain('Utilidad')
  })

  it('el bloque que el prototipo suma de más vale $1.155 y queda fuera del total', () => {
    const quote = usaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    const snap = quote.constants_snapshot
    const bloqueFlete =
      snapNum(snap, 'flete') +
      snapNum(snap, 'gto_pto') +
      snapNum(snap, 'gto_garage') +
      snapNum(snap, 'utility')
    expect(bloqueFlete).toBe(1155)
    // El total es el del motor, no el del prototipo: la diferencia es el bloque.
    expect(a.totalUsd).toBe(quote.computed_total_usd)
    expect(sumTramosUsd(a.tramos) + bloqueFlete - a.totalUsd).toBe(bloqueFlete)
  })

  it('la base imponible sí es el CIF del motor', () => {
    const quote = usaQuote()
    const a = buildAppraisalAmounts(quote, OPTS)
    expect(a.taxBase?.amountUsd).toBe(quote.computed_cif)
    expect(a.taxBase?.amountUsd).toBe(35108.76)
  })
})

describe('buildAppraisalAmounts — paridad con el motor', () => {
  it('los tramos reproducen `usdCosts + taxTotal + policy` de computeQuote', () => {
    const c = computeQuote(PROTOTYPE_INPUTS)
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    const byKey = (k: string) =>
      a.tramos.find((t) => t.key === k)?.amountUsd ?? 0
    expect(byKey('impuestos')).toBe(c.computed_tax_total)
    expect(byKey('poliza')).toBe(c.computed_policy)
    expect(byKey('compra') + byKey('usa')).toBeCloseTo(
      c.computed_total_usd - c.computed_tax_total - c.computed_policy,
      2,
    )
    expect(sumTramosUsd(a.tramos)).toBe(c.computed_total_usd)
    expect(sumTramosBob(a.tramos)).toBe(c.computed_total_bob)
  })

  it('`hybrid_export_cost` y la cuenta especial entran al tramo de cargos USA', () => {
    const conExtras = buildAppraisalAmounts(
      usaQuote({ ...PROTOTYPE_INPUTS, hybrid_export_cost: 2500 }),
      OPTS,
    )
    const sinExtras = buildAppraisalAmounts(
      usaQuote({
        ...PROTOTYPE_INPUTS,
        hybrid_export_cost: 0,
        special_usa_account_enabled: false,
      }),
      OPTS,
    )
    const usaTramo = (a: ReturnType<typeof buildAppraisalAmounts>) =>
      a.tramos.find((t) => t.key === 'usa')
    // La cuenta especial también alimenta la base de la comisión por giro, así
    // que el delta no es sólo su monto: suma además lo que ese monto generó de
    // comisión (1000 * transfer_percent).
    const extraComisionPorCuentaEspecial =
      1000 * PROTOTYPE_INPUTS.transfer_percent
    expect(usaTramo(conExtras)?.amountUsd).toBe(
      (usaTramo(sinExtras)?.amountUsd ?? 0) +
        2500 +
        1000 +
        extraComisionPorCuentaEspecial,
    )
    expect(
      usaTramo(conExtras)?.items.some(
        (i) => i.label === 'Costo exportación híbrido',
      ),
    ).toBe(true)
    expect(
      usaTramo(sinExtras)?.items.some((i) => i.label === 'Cuenta especial USA'),
    ).toBe(false)
  })

  it('cuenta especial habilitada con monto en cero da lo mismo que deshabilitada, sin comisión de más', () => {
    const habilitadaEnCero = buildAppraisalAmounts(
      usaQuote({ ...PROTOTYPE_INPUTS, special_usa_account: 0 }),
      OPTS,
    )
    const deshabilitada = buildAppraisalAmounts(
      usaQuote({ ...PROTOTYPE_INPUTS, special_usa_account_enabled: false }),
      OPTS,
    )
    const usaTramo = (a: ReturnType<typeof buildAppraisalAmounts>) =>
      a.tramos.find((t) => t.key === 'usa')
    expect(usaTramo(habilitadaEnCero)?.amountUsd).toBe(
      usaTramo(deshabilitada)?.amountUsd,
    )
  })
})

describe('buildAppraisalAmounts — anchos derivados del monto', () => {
  it('la razón entre anchos es la razón entre montos', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    for (const t of a.tramos) {
      const width = Number.parseFloat(t.width.replace('%', ''))
      expect(width).toBeCloseTo((t.amountUsd / a.totalUsd) * 100, 2)
    }
  })

  it('los anchos suman 100,00%', () => {
    const a = buildAppraisalAmounts(usaQuote(), OPTS)
    const total = a.tramos.reduce(
      (s, t) => s + Number.parseFloat(t.width.replace('%', '')),
      0,
    )
    expect(total).toBeCloseTo(100, 1)
  })
})

describe('buildAppraisalAmounts — cotización en cero', () => {
  it('no produce NaN: porcentajes en 0 y anchos "0%"', () => {
    const a = buildAppraisalAmounts(baseQuote(), OPTS)
    expect(a.totalUsd).toBe(0)
    for (const t of a.tramos) {
      expect(Number.isNaN(t.percent)).toBe(false)
      expect(t.percent).toBe(0)
      expect(t.width).toBe('0%')
    }
    expect(sumTramosUsd(a.tramos)).toBe(0)
  })
})

describe('buildAppraisalAmounts — Oficina con descuento', () => {
  it('el descuento es una línea negativa y el tramo ya viene rebajado', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 500), OPTS)
    const venta = a.tramos[0]
    expect(venta?.amountUsd).toBe(17500)
    expect(venta?.items).toEqual([
      { label: 'Precio acordado', amountUsd: 18000 },
      { label: 'Descuento', amountUsd: -500 },
    ])
  })

  it('sin descuento no aparece la línea', () => {
    const a = buildAppraisalAmounts(officeQuote(18000, 0), OPTS)
    expect(a.tramos[0]?.items).toHaveLength(1)
  })
})
