import { describe, expect, it } from 'vitest'
import {
  computeDealerQuote,
  dealerQuoteRow,
  defaultDealerInputs,
  type DealerInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import {
  buildDealerCardContextFromQuote,
  buildDealerExportData,
  buildDealerPairShareSummary,
  buildDealerShareSummary,
  dealerCardParamsFromQuote,
  dealerContainerTitle,
  dealerPairShareSummaryOf,
  dealerShareSummaryOf,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer-export-data'
import {
  buildDealerEditPrefill,
  buildDealerPrefillParams,
  dealerPrefillFromParams,
} from '@/features/cotizaciones/dealer/lib/dealer-prefill'
import { buildAppraisalAmounts } from '@/features/cotizaciones/lib/quote-appraisal-amounts'
import { buildVehicleText } from '@/features/share/share'
import {
  DEALER_FORMULA_KEYS,
  type DealerFormulaParams,
} from '@/features/configuracion/lib/quote-formula'
import type { QuoteDetail, QuoteWithLinks } from '@/features/cotizaciones/types'

/**
 * La compra dealer de punta a punta SIN base: el motor arma la fila, y de esa
 * fila salen la tarjeta, el texto de Compartir, la tasación y el prefill de
 * «Cotizar de nuevo»/Editar. Los totales son los dos dorados del Excel (TCO 11,84
 * · TCP 12,30, póliza manual).
 */

const FORMULA = Object.fromEntries(
  DEALER_FORMULA_KEYS.map((k) => [k, 0]),
) as unknown as DealerFormulaParams

const PARAMS: DealerFormulaParams = {
  ...FORMULA,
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
const RATES = { blue_dollar: 12.3, official_dollar: 11.84 }

function quoteOf(inputs: DealerInputs): QuoteDetail {
  const c = computeDealerQuote(inputs)
  const row = dealerQuoteRow(inputs, c, {
    title: '2025 Toyota Corolla',
    exchange_mode: 'blue',
    show_bob: true,
  })
  return {
    ...row,
    id: 'q1',
    created_at: '2026-10-30T15:00:00Z',
    creator: { full_name: 'Diego Blanco', handle: 'diego' },
    lead: { id: 'l1', full_name: 'Ana Pérez' },
    vehicle: null,
  } as unknown as QuoteDetail
}

const golden20: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 20),
  dealer_price: 65000,
  policy_manual_usd: 23000,
}
const golden40: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 40),
  dealer_price: 36000,
  table_value: 30000,
  hybrid_export_cost: null,
}

describe('la tarjeta de una compra dealer', () => {
  it('lee los números de la fila: contenedor, rubros, nacionalización y total', () => {
    const p = dealerCardParamsFromQuote(quoteOf(golden20), {
      title: 'X',
      exchangeMode: 'blue',
    })
    expect(p).toMatchObject({
      container: 20,
      dealerPrice: 65000,
      fees: 6500,
      transferUsa: 2860,
      crane: 1200,
      transport: 9000,
      hybridExportRemoved: false,
      hybridExportCost: 1200,
      commission: 1000,
      documentation: 700,
      nationalization: 23000,
      totalUsdBlue: 109600,
      totalBob: 1348078,
    })
  })

  it('el export quitado no aparece: ni en el contexto ni en los grupos', () => {
    const quote = quoteOf(golden40)
    const ctx = buildDealerCardContextFromQuote(quote, {
      title: 'X',
      exchangeMode: 'blue',
    })
    expect(ctx.show_hybrid_export).toBe(false)
    expect(ctx.hybrid_export_cost).toBe(0)
    const data = buildDealerExportData(
      'q1',
      dealerCardParamsFromQuote(quote, { title: 'X', exchangeMode: 'blue' }),
    )
    const labels = data.groups.flatMap((g) => g.items.map((i) => i.label))
    expect(labels).not.toContain('Export. Hybrid o Electric')
  })

  it('tres bloques: paralelo 2 días, paralelo 7 días y oficial 4 meses', () => {
    const data = buildDealerExportData(
      'q1',
      dealerCardParamsFromQuote(quoteOf(golden20), {
        title: 'X',
        exchangeMode: 'blue',
      }),
    )
    expect(data.groups.map((g) => [g.accent, g.plazo])).toEqual([
      ['parallel', '2 días'],
      ['parallel', '7 días'],
      ['official', '4 meses (aprox.)'],
    ])
    expect(data.groups[0]?.items.map((i) => i.label)).toEqual([
      'Precio Dealer',
      'Fees y/o tax',
      'Transferencia a USA',
    ])
    expect(data.groups[0]?.items[2]?.description).toBe('Comisión giro 4%')
    expect(data.totalUsd).toBe(109600)
    expect(data.totalUsdOfficial).toBe(110460)
  })

  it('el total según el modo: oficial = suma nominal, el resto = paralelo', () => {
    const quote = quoteOf(golden20)
    const total = (exchangeMode: 'official' | 'blue') =>
      buildDealerCardContextFromQuote(quote, { title: 'X', exchangeMode })
        .total_usd_display
    expect(total('blue')).toBe(109600)
    expect(total('official')).toBe(110460)
  })

  it('el título del contenedor', () => {
    expect(dealerContainerTitle(20)).toBe('1 VEHÍCULO CONTENEDOR DE 20 TN')
    expect(dealerContainerTitle(40)).toBe('2 VEHÍCULOS CONTENEDOR DE 40 TN')
  })
})

describe('el texto de Compartir sin vehículo', () => {
  it('título, contenedor, rubros, total y asesor', () => {
    const quote = quoteOf(golden20)
    const text = buildVehicleText(
      {
        ...(quote as unknown as QuoteWithLinks),
        summary: dealerShareSummaryOf(quote as unknown as QuoteWithLinks),
      },
      'bolivia',
      'Diego B.',
    )
    expect(text.split('\n')).toEqual([
      '2025 Toyota Corolla',
      '1 VEHÍCULO CONTENEDOR DE 20 TN',
      'Precio Dealer: $65,000',
      'Fees y/o tax: $6,500',
      'Transferencia a USA: $2,860',
      'Grúa: $1,200',
      'Export. Hybrid o Electric: $1,200',
      'Transporte: $9,000',
      'Comisión: $1,000',
      'Documentación de ingreso: $700',
      'Nacionalización: $23,000',
      'TOTAL DÓLARES (APROX.): $109,600',
      'Todo con papeles, fuera de Aduana Nacional Cochabamba',
      'Asesor: Diego B.',
    ])
  })

  it('un origen con vehículo no lleva resumen', () => {
    expect(
      dealerShareSummaryOf({
        import_source: 'usa',
      } as unknown as QuoteWithLinks),
    ).toBeNull()
  })

  it('sin export híbrido, la línea no está', () => {
    const summary = buildDealerShareSummary(
      dealerCardParamsFromQuote(quoteOf(golden40), {
        title: 'X',
        exchangeMode: 'blue',
      }),
    )
    expect(summary.heading).toBe('2 VEHÍCULOS CONTENEDOR DE 40 TN')
    expect(summary.lines.join('\n')).not.toContain('Export')
  })
})

/** Una pareja de verdad: el 20 y el 40 con las mismas entradas (sólo cambian transporte y export, que son del contenedor). */
const real20: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 20),
  dealer_price: 65000,
  policy_manual_usd: 23000,
}
const real40: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 40),
  dealer_price: 65000,
  policy_manual_usd: 23000,
}

/** El 40 Tn dorado del Excel (63.460): póliza manual 14.000, la misma forma que el 20 dorado. */
const goldenManual40: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 40),
  dealer_price: 36000,
  policy_manual_usd: 14000,
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`

describe('el texto de Compartir de la pareja 20/40 Tn', () => {
  it('lo común una vez y un bloque por contenedor, el de 20 primero', () => {
    const total40 = computeDealerQuote(real40).total_usd_blue
    const summary = dealerPairShareSummaryOf(
      quoteOf(real20) as unknown as QuoteWithLinks,
      quoteOf(real40) as unknown as QuoteWithLinks,
    )
    expect(summary).not.toBeNull()
    const text = buildVehicleText(
      {
        ...(quoteOf(real20) as unknown as QuoteWithLinks),
        summary,
      },
      'bolivia',
      'Diego B.',
    )
    expect(text.split('\n')).toEqual([
      '2025 Toyota Corolla',
      'COTIZACIÓN VEHÍCULOS DEALER EEUU - BOL',
      'Precio Dealer: $65,000',
      'Fees y/o tax: $6,500',
      'Transferencia a USA: $2,860',
      'Grúa: $1,200',
      'Comisión: $1,000',
      'Documentación de ingreso: $700',
      'Nacionalización: $23,000',
      '',
      '1 VEHÍCULO CONTENEDOR DE 20 TN',
      'Export. Hybrid o Electric: $1,200',
      'Transporte: $9,000',
      'TOTAL DÓLARES (APROX.): $109,600',
      '',
      '2 VEHÍCULOS CONTENEDOR DE 40 TN',
      'Export. Hybrid o Electric: $600',
      'Transporte: $5,300',
      `TOTAL DÓLARES (APROX.): ${usd(total40)}`,
      '',
      'Todo con papeles, fuera de Aduana Nacional Cochabamba',
      'Asesor: Diego B.',
    ])
  })

  it('con los dos dorados del Excel: $109.600 en el bloque de 20 y $63.460 en el de 40', () => {
    const paramsOf = (inputs: DealerInputs) =>
      dealerCardParamsFromQuote(quoteOf(inputs), {
        title: 'X',
        exchangeMode: 'blue',
      })
    const summary = buildDealerPairShareSummary(
      paramsOf(golden20),
      paramsOf(goldenManual40),
    )
    const [s20, s40] = summary.sections ?? []
    expect(s20?.heading).toBe(dealerContainerTitle(20))
    expect(s40?.heading).toBe(dealerContainerTitle(40))
    expect(s20?.lines.at(-1)).toBe('TOTAL DÓLARES (APROX.): $109,600')
    expect(s40?.lines.at(-1)).toBe('TOTAL DÓLARES (APROX.): $63,460')
    // Los dorados salen de entradas distintas (dealer 65.000 vs 36.000): lo que difiere no se
    // esconde en lo común, cae en el bloque de cada contenedor.
    expect(summary.lines.join('\n')).not.toContain('Precio Dealer')
    expect(s20?.lines).toContain('Precio Dealer: $65,000')
    expect(s40?.lines).toContain('Precio Dealer: $36,000')
  })

  it('el export quitado en la pareja no aparece en ningún bloque', () => {
    const removed = { ...real40, hybrid_export_cost: null }
    const summary = dealerPairShareSummaryOf(
      quoteOf({
        ...real20,
        hybrid_export_cost: null,
      }) as unknown as QuoteWithLinks,
      quoteOf(removed) as unknown as QuoteWithLinks,
    )
    const all = [
      ...(summary?.lines ?? []),
      ...(summary?.sections ?? []).flatMap((s) => s.lines),
    ]
    expect(all.join('\n')).not.toContain('Export')
  })

  it('un origen con vehículo no arma resumen de pareja', () => {
    const usa = { import_source: 'usa' } as unknown as QuoteWithLinks
    expect(dealerPairShareSummaryOf(usa, usa)).toBeNull()
  })
})

describe('la tasación', () => {
  it('póliza manual: un solo número y sin base imponible; suma el total', () => {
    const amounts = buildAppraisalAmounts(quoteOf(golden20), {
      exchangeMode: 'blue',
    })
    expect(amounts.taxBase).toBeNull()
    const nat = amounts.tramos.find((t) => t.key === 'poliza')
    expect(nat?.items.map((i) => i.label)).toEqual([
      'Nacionalización (póliza manual)',
    ])
    expect(amounts.totalUsd).toBe(109600)
  })

  it('póliza por fórmula: impuestos y despacho, y la base imponible aparte', () => {
    const amounts = buildAppraisalAmounts(quoteOf(golden40), {
      exchangeMode: 'blue',
    })
    const nat = amounts.tramos.find((t) => t.key === 'poliza')
    expect(nat?.items.map((i) => i.label)).toEqual([
      'Gravamen arancelario',
      'IVA',
      'ICE',
      'Factura de garaje',
      'Agencia',
      'Gas y SAO',
      'Factura de venta',
      'Almacenaje',
    ])
    expect(amounts.taxBase?.label).toBe('Base imponible (CIF)')
    expect(amounts.taxBase?.amountUsd).toBeGreaterThan(0)
    const compra = amounts.tramos.find((t) => t.key === 'compra')
    expect(compra?.items.some((i) => i.informational)).toBe(true)
  })
})

describe('«Cotizar de nuevo» y Editar', () => {
  it.each([
    ['20 Tn, póliza manual', golden20],
    ['40 Tn, póliza por fórmula y sin export híbrido', golden40],
  ])('%s: la URL reproduce los inputs y el mismo total', (_label, inputs) => {
    const quote = quoteOf(inputs)
    const params = buildDealerPrefillParams(
      quote as unknown as QuoteWithLinks,
      'blue',
    )
    expect(params.get('source')).toBe('dealer')
    expect(params.get('lead_name')).toBe('Ana Pérez')

    // Por la URL de verdad: serializada y vuelta a leer.
    const reread = new URLSearchParams(params.toString())
    const prefill = dealerPrefillFromParams((k) => reread.get(k) ?? undefined)
    expect(prefill.title).toBe('2025 Toyota Corolla')
    expect(prefill.lead).toEqual({ id: 'l1', name: 'Ana Pérez' })

    const rebuilt: DealerInputs = {
      ...defaultDealerInputs(PARAMS, RATES, prefill.inputs?.container ?? 20),
      ...prefill.inputs,
    }
    expect(rebuilt).toEqual(inputs)
    expect(computeDealerQuote(rebuilt)).toEqual(computeDealerQuote(inputs))
  })

  it('usa los montos guardados aunque la fórmula de hoy sea otra', () => {
    const quote = quoteOf(golden20)
    const prefill = buildDealerEditPrefill(
      quote as unknown as QuoteWithLinks,
      'blue',
    )
    const today = {
      ...PARAMS,
      quote_dealer_crane: 9999,
      quote_ga_percent: 0.5,
    }
    const rebuilt: DealerInputs = {
      ...defaultDealerInputs(today, RATES, 20),
      ...prefill.inputs,
    }
    expect(rebuilt.crane).toBe(1200)
    expect(rebuilt.ga_percent).toBe(0.05)
  })

  it('el export quitado y la póliza manual viajan como marca', () => {
    const removed = buildDealerPrefillParams(
      quoteOf(golden40) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(removed.get('hybrid_export_removed')).toBe('true')
    expect(removed.has('hybrid_export_cost')).toBe(false)
    expect(removed.has('policy_manual_usd')).toBe(false)

    const manual = buildDealerPrefillParams(
      quoteOf(golden20) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(manual.get('policy_manual_usd')).toBe('23000')
    expect(manual.get('container')).toBe('20')
  })

  it('un contenedor inválido en la URL cae al default', () => {
    const prefill = dealerPrefillFromParams((k) =>
      k === 'container' ? '30' : k === 'dealer_price' ? 'abc' : undefined,
    )
    expect(prefill.inputs).toBeUndefined()
  })
})
