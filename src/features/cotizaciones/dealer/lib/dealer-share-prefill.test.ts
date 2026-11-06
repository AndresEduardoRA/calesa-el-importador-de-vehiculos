import { describe, expect, it } from 'vitest'
import {
  computeDealerQuote,
  dealerInputsOf,
  dealerPairRows,
  dealerQuoteRow,
  defaultDealerInputs,
  defaultDealerPairInputs,
  resolveDealerPairInputs,
  storedDealerVehicleType,
  type DealerInputs,
  type DealerPairInputs,
} from '@/features/cotizaciones/dealer/lib/build-quote-dealer'
import { buildDealerPairForEdit } from '@/features/cotizaciones/dealer/lib/dealer-pair-edit'
import { dealerVehicleTypeChange } from '@/features/cotizaciones/dealer/lib/dealer-vehicle-type'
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
  vehicle_type: 'auto',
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
      vehicleType: 'hybrid',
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
    expect(dealerContainerTitle(20)).toBe('1 VEHÍCULO CONTENEDOR DE 20 PIES')
    expect(dealerContainerTitle(40)).toBe('2 VEHÍCULOS CONTENEDOR DE 40 PIES')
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
      '1 VEHÍCULO CONTENEDOR DE 20 PIES',
      'Precio Dealer: $65,000',
      'Fees y/o tax: $6,500',
      'Transferencia a USA: $2,860',
      'Grúa: $1,200',
      'Export. Hybrid o Electric: $1,200',
      'Transporte: $9,000',
      'Comisión: $1,000',
      'Documentación de ingreso: $700',
      'Nacionalización: $23,000',
      'TOTAL DÓLARES: $109,600',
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
    expect(summary.heading).toBe('2 VEHÍCULOS CONTENEDOR DE 40 PIES')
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

/** El 40 pies dorado del Excel (63.460): póliza manual 14.000, la misma forma que el 20 dorado. */
const goldenManual40: DealerInputs = {
  ...defaultDealerInputs(PARAMS, RATES, 40),
  dealer_price: 36000,
  policy_manual_usd: 14000,
}

const usd = (n: number) => `$${n.toLocaleString('en-US')}`

describe('el texto de Compartir de la pareja 20/40 pies', () => {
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
      '1 VEHÍCULO CONTENEDOR DE 20 PIES',
      'Export. Hybrid o Electric: $1,200',
      'Transporte: $9,000',
      'TOTAL DÓLARES: $109,600',
      '',
      '2 VEHÍCULOS CONTENEDOR DE 40 PIES',
      'Export. Hybrid o Electric: $600',
      'Transporte: $5,300',
      `TOTAL DÓLARES: ${usd(total40)}`,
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
    expect(s20?.lines.at(-1)).toBe('TOTAL DÓLARES: $109,600')
    expect(s40?.lines.at(-1)).toBe('TOTAL DÓLARES: $63,460')
    // Los dorados salen de entradas distintas (dealer 65.000 vs 36.000): lo que difiere no se
    // esconde en lo común, cae en el bloque de cada contenedor.
    expect(summary.lines.join('\n')).not.toContain('Precio Dealer')
    expect(s20?.lines).toContain('Precio Dealer: $65,000')
    expect(s40?.lines).toContain('Precio Dealer: $36,000')
  })

  it('el export quitado en la pareja no aparece en ningún bloque', () => {
    const removed: DealerInputs = {
      ...real40,
      vehicle_type: 'auto',
      hybrid_export_cost: null,
    }
    const summary = dealerPairShareSummaryOf(
      quoteOf({
        ...real20,
        vehicle_type: 'auto' as const,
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

/** Lo que el cotizador arma con la URL de «Cotizar de nuevo»: serializada y vuelta a leer. */
function throughTheUrl(params: URLSearchParams): DealerPairInputs {
  const reread = new URLSearchParams(params.toString())
  const prefill = dealerPrefillFromParams((k) => reread.get(k) ?? undefined)
  return resolveDealerPairInputs(PARAMS, RATES, prefill.inputs)
}

describe('«Cotizar de nuevo» y Editar', () => {
  describe('sobre una dealer SUELTA: trae sus valores y el otro contenedor toma los de la fórmula', () => {
    it.each([
      [20, 'póliza manual', golden20],
      [40, 'póliza por fórmula y sin export híbrido', golden40],
    ] as const)(
      '%i pies, %s: reproduce los inputs y el mismo total',
      (container, _label, inputs) => {
        const quote = quoteOf(inputs)
        const params = buildDealerPrefillParams(
          quote as unknown as QuoteWithLinks,
          'blue',
        )
        expect(params.get('source')).toBe('dealer')
        expect(params.get('lead_name')).toBe('Ana Pérez')
        // Sólo viaja SU contenedor; el contenedor en sí no viaja (recotizar crea una pareja).
        const other = container === 20 ? 40 : 20
        expect(params.has(`transport_${container}`)).toBe(true)
        expect(params.has(`transport_${other}`)).toBe(false)
        expect(params.has('container')).toBe(false)
        expect(params.has('transport')).toBe(false)

        const reread = new URLSearchParams(params.toString())
        const prefill = dealerPrefillFromParams(
          (k) => reread.get(k) ?? undefined,
        )
        expect(prefill.title).toBe('2025 Toyota Corolla')
        expect(prefill.lead).toEqual({ id: 'l1', name: 'Ana Pérez' })

        const pair = throughTheUrl(params)
        expect(dealerInputsOf(pair, container)).toEqual(inputs)
        expect(computeDealerQuote(dealerInputsOf(pair, container))).toEqual(
          computeDealerQuote(inputs),
        )
        // El otro contenedor: el transporte de la fórmula.
        expect(pair[`transport_${other}`]).toBe(other === 20 ? 9000 : 5300)
      },
    )

    it('con el export puesto, la otra celda queda con el default de su contenedor (el switch es uno solo)', () => {
      const pair = throughTheUrl(
        buildDealerPrefillParams(
          quoteOf(golden20) as unknown as QuoteWithLinks,
          'blue',
        ),
      )
      expect(pair.hybrid_export_20).toBe(1200)
      expect(pair.hybrid_export_40).toBe(600)
    })
  })

  describe('sobre una PAREJA: trae los dos transportes, el export y el destino', () => {
    const base: DealerPairInputs = {
      ...defaultDealerPairInputs(PARAMS, RATES),
      vehicle_type: 'hybrid',
      dealer_price: 65000,
      policy_manual_usd: 23000,
      transport_20: 9600,
      transport_40: 5800,
      hybrid_export_20: 1500,
      hybrid_export_40: 650,
    }

    function pairQuotes(pair: DealerPairInputs, destination: string | null) {
      const rows = dealerPairRows(
        pair,
        { title: '2025 Toyota Corolla', exchange_mode: 'blue', show_bob: true },
        { pairId: 'p1', destination },
      )
      const detail = (row: (typeof rows)[20], id: string) =>
        ({
          ...row,
          id,
          created_at: '2026-10-30T15:00:00Z',
          creator: { full_name: 'Diego Blanco', handle: 'diego' },
          lead: { id: 'l1', full_name: 'Ana Pérez' },
          vehicle: null,
        }) as unknown as QuoteDetail
      return { q20: detail(rows[20], 'q20'), q40: detail(rows[40], 'q40') }
    }

    it('con la hermana a mano viajan los dos lados y el destino; sale lo mismo por la de 20 que por la de 40', () => {
      const { q20, q40 } = pairQuotes(base, 'Miami')
      const from20 = buildDealerPrefillParams(q20, 'blue', q40)
      const from40 = buildDealerPrefillParams(q40, 'blue', q20)

      for (const params of [from20, from40]) {
        expect(params.get('transport_20')).toBe('9600')
        expect(params.get('transport_40')).toBe('5800')
        expect(params.get('hybrid_export_20')).toBe('1500')
        expect(params.get('hybrid_export_40')).toBe('650')
        expect(params.get('destination')).toBe('Miami')
        expect(throughTheUrl(params)).toEqual(base)
      }
      expect(from20.toString()).toBe(from40.toString())
    })

    it('el prefill lleva el destino', () => {
      const { q20, q40 } = pairQuotes(base, 'Miami')
      const prefill = dealerPrefillFromParams(
        (k) => buildDealerPrefillParams(q20, 'blue', q40).get(k) ?? undefined,
      )
      expect(prefill.destination).toBe('Miami')
    })

    it('sin hermana a mano se comporta como una suelta: el otro lado toma el de la fórmula', () => {
      const { q40 } = pairQuotes(base, null)
      const pair = throughTheUrl(buildDealerPrefillParams(q40, 'blue'))
      expect(pair.transport_40).toBe(5800)
      expect(pair.transport_20).toBe(9000)
    })

    it('sin Híbrido / Eléctrico viaja el tipo, ninguna celda de export y el round trip lo deja apagado', () => {
      const off: DealerPairInputs = {
        ...base,
        vehicle_type: 'auto',
        hybrid_export_20: null,
        hybrid_export_40: null,
      }
      const { q20, q40 } = pairQuotes(off, null)
      const params = buildDealerPrefillParams(q20, 'blue', q40)
      expect(params.get('vehicle_type')).toBe('auto')
      expect(params.has('hybrid_export_20')).toBe(false)
      expect(params.has('hybrid_export_40')).toBe(false)
      expect(params.has('destination')).toBe(false)
      expect(throughTheUrl(params)).toEqual(off)
    })

    it('Editar: la pareja lleva su id, el token como string y los dos lados; una suelta lleva su contenedor', () => {
      const { q20, q40 } = pairQuotes(base, 'Houston')
      const pairForEdit = buildDealerPairForEdit('p1', [
        {
          id: 'q20',
          dealer_container: 20,
          transport: 9600,
          hybrid_export_cost: 1500,
          dealer_destination: 'Houston',
          updated_at: '2026-11-04T16:46:03.605304+00:00',
        },
        {
          id: 'q40',
          dealer_container: 40,
          transport: 5800,
          hybrid_export_cost: 650,
          dealer_destination: 'Houston',
          updated_at: '2026-11-04T16:46:03.605304+00:00',
        },
      ])
      // Abierta por la de 40: la hermana (la de 20) sale de la lectura de las dos filas.
      const prefill = buildDealerEditPrefill(q40, 'blue', pairForEdit)
      expect(prefill.pair).toEqual({
        id: 'p1',
        updatedAt: '2026-11-04T16:46:03.605304+00:00',
      })
      expect(prefill.container).toBeUndefined()
      expect(prefill.destination).toBe('Houston')
      expect(resolveDealerPairInputs(PARAMS, RATES, prefill.inputs)).toEqual(
        base,
      )

      const loose = buildDealerEditPrefill(
        quoteOf(golden40) as unknown as QuoteWithLinks,
        'blue',
      )
      expect(loose.pair).toBeUndefined()
      expect(loose.container).toBe(40)
      void q20
    })
  })

  it('desde el drawer de un lead (sólo título y cliente) no viaja ningún monto y el export arranca apagado', () => {
    const prefill = dealerPrefillFromParams(
      (k) =>
        ({ title: 'RAV4', lead_id: 'l1', lead_name: 'Ana Pérez' })[
          k as 'title'
        ],
    )
    expect(prefill).toEqual({
      title: 'RAV4',
      lead: { id: 'l1', name: 'Ana Pérez' },
    })
    const pair = resolveDealerPairInputs(PARAMS, RATES, prefill.inputs)
    expect(pair).toEqual(defaultDealerPairInputs(PARAMS, RATES))
    expect(pair.hybrid_export_20).toBeNull()
    expect(pair.hybrid_export_40).toBeNull()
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
    const rebuilt = resolveDealerPairInputs(today, RATES, prefill.inputs)
    expect(rebuilt.crane).toBe(1200)
    expect(rebuilt.ga_percent).toBe(0.05)
  })

  it('la póliza manual viaja como marca, y sólo si el snapshot la trae', () => {
    const manual = buildDealerPrefillParams(
      quoteOf(golden20) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(manual.get('policy_manual_usd')).toBe('23000')
    const formula = buildDealerPrefillParams(
      quoteOf(golden40) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(formula.has('policy_manual_usd')).toBe(false)
    expect(formula.get('vehicle_type')).toBe('auto')
  })

  it('el vínculo con la ficha del catálogo dealer viaja en las dos direcciones, y sólo si es un uuid', () => {
    const ficha = '5b0f4a52-9a53-4f6c-8f64-2d1f5b3a9c11'
    const quote = {
      ...quoteOf(golden20),
      dealer_vehicle_id: ficha,
    } as unknown as QuoteWithLinks
    const params = buildDealerPrefillParams(quote, 'blue')
    expect(params.get('dealer_vehicle_id')).toBe(ficha)
    expect(
      dealerPrefillFromParams((k) => params.get(k) ?? undefined)
        .dealer_vehicle_id,
    ).toBe(ficha)
    expect(buildDealerEditPrefill(quote, 'blue').dealer_vehicle_id).toBe(ficha)

    // Sin vínculo no viaja nada; y algo que no es un uuid no puede ser una ficha.
    expect(
      buildDealerPrefillParams(
        quoteOf(golden20) as unknown as QuoteWithLinks,
        'blue',
      ).has('dealer_vehicle_id'),
    ).toBe(false)
    expect(
      dealerPrefillFromParams((k) =>
        k === 'dealer_vehicle_id' ? 'no-es-un-uuid' : undefined,
      ).dealer_vehicle_id,
    ).toBeUndefined()
  })

  it('la condición del precio (nuevo / usado, D5) viaja con el vínculo, en las dos direcciones; sin ficha o sin condición, no', () => {
    const ficha = '5b0f4a52-9a53-4f6c-8f64-2d1f5b3a9c11'
    const quote = {
      ...quoteOf(golden20),
      dealer_vehicle_id: ficha,
      constants_snapshot: {
        ...(quoteOf(golden20).constants_snapshot as Record<string, unknown>),
        dealer_price_condition: 'used',
      },
    } as unknown as QuoteWithLinks
    const params = buildDealerPrefillParams(quote, 'blue')
    expect(params.get('dealer_price_condition')).toBe('used')
    expect(
      dealerPrefillFromParams((k) => params.get(k) ?? undefined)
        .dealer_price_condition,
    ).toBe('used')
    // Editar muestra la guardada (no la recalcula de la ficha).
    expect(buildDealerEditPrefill(quote, 'blue').dealer_price_condition).toBe(
      'used',
    )

    // Una cotización anterior a los dos precios no trae condición: abre sin ella.
    const old = {
      ...quoteOf(golden20),
      dealer_vehicle_id: ficha,
    } as unknown as QuoteWithLinks
    expect(
      buildDealerPrefillParams(old, 'blue').has('dealer_price_condition'),
    ).toBe(false)
    expect(
      buildDealerEditPrefill(old, 'blue').dealer_price_condition,
    ).toBeUndefined()

    // Sin ficha la condición no tiene sentido, y un valor raro se descarta.
    expect(
      dealerPrefillFromParams((k) =>
        k === 'dealer_price_condition' ? 'used' : undefined,
      ).dealer_price_condition,
    ).toBeUndefined()
    expect(
      dealerPrefillFromParams((k) =>
        k === 'dealer_vehicle_id'
          ? ficha
          : k === 'dealer_price_condition'
            ? 'seminuevo'
            : undefined,
      ).dealer_price_condition,
    ).toBeUndefined()
  })

  it('un valor inválido en la URL se descarta, y el contenedor ya no se lee', () => {
    const prefill = dealerPrefillFromParams((k) =>
      k === 'container'
        ? '40'
        : k === 'dealer_price' || k === 'transport_20'
          ? 'abc'
          : undefined,
    )
    expect(prefill.inputs).toBeUndefined()
    expect(prefill.container).toBeUndefined()
  })
})

describe('una dealer anterior al tipo de vehículo abre con el tipo deducido y sin mover un monto', () => {
  /** La fila como la guardaba el código anterior: sin `vehicle_type` en el snapshot. */
  function oldQuoteOf(inputs: DealerInputs): QuoteDetail {
    const q = quoteOf(inputs)
    const { vehicle_type: _type, ...snap } = q.constants_snapshot as Record<
      string,
      unknown
    >
    return { ...q, constants_snapshot: snap } as unknown as QuoteDetail
  }

  const LINKS = {
    title: '2025 Toyota Corolla',
    exchange_mode: 'blue' as const,
    show_bob: true,
  }

  it.each([
    [20, 'con export presente → Híbrido / Eléctrico', golden20, 'hybrid'],
    [40, 'con el export quitado → Auto Gasolina', golden40, 'auto'],
  ] as const)(
    '%i pies, %s: guardarla otra vez sin tocar nada deja la misma fila',
    (container, _label, inputs, expected) => {
      const old = oldQuoteOf(inputs)
      expect(old.constants_snapshot).not.toHaveProperty('vehicle_type')
      expect(storedDealerVehicleType(old)).toBe(expected)

      const prefill = buildDealerEditPrefill(
        old as unknown as QuoteWithLinks,
        'blue',
      )
      const pair = resolveDealerPairInputs(PARAMS, RATES, prefill.inputs)
      expect(pair.vehicle_type).toBe(expected)

      const original = dealerQuoteRow(inputs, computeDealerQuote(inputs), LINKS)
      const reopened = dealerPairRows(pair, LINKS, {
        pairId: 'p1',
        destination: null,
      })[container]
      expect(reopened).toEqual({
        ...original,
        dealer_pair_id: 'p1',
        dealer_destination: null,
      })
    },
  )

  it('un snapshot nulo (una suelta sembrada a mano) se lee con export: Híbrido / Eléctrico', () => {
    expect(storedDealerVehicleType({ constants_snapshot: null })).toBe('hybrid')
    expect(
      storedDealerVehicleType({
        constants_snapshot: { hybrid_export_removed: true },
      }),
    ).toBe('auto')
  })

  it('un tipo guardado que no es uno de los cuatro se ignora y se deduce', () => {
    expect(
      storedDealerVehicleType({ constants_snapshot: { vehicle_type: 'bus' } }),
    ).toBe('hybrid')
    expect(
      storedDealerVehicleType({
        constants_snapshot: { vehicle_type: 7, hybrid_export_removed: true },
      }),
    ).toBe('auto')
  })

  it('una URL anterior al tipo: el export quitado da Auto Gasolina y el valor del export, Híbrido / Eléctrico', () => {
    const removed = dealerPrefillFromParams((k) =>
      k === 'hybrid_export_removed' ? 'true' : undefined,
    )
    const off = resolveDealerPairInputs(PARAMS, RATES, removed.inputs)
    expect(off.vehicle_type).toBe('auto')
    expect(off.hybrid_export_20).toBeNull()
    expect(off.hybrid_export_40).toBeNull()

    const present = dealerPrefillFromParams((k) =>
      k === 'hybrid_export_20' ? '1500' : undefined,
    )
    const on = resolveDealerPairInputs(PARAMS, RATES, present.inputs)
    expect(on.vehicle_type).toBe('hybrid')
    expect(on.hybrid_export_20).toBe(1500)
    expect(on.hybrid_export_40).toBe(600)
  })

  it('un tipo inválido en la URL se descarta', () => {
    const prefill = dealerPrefillFromParams((k) =>
      k === 'vehicle_type' ? 'bus' : undefined,
    )
    expect(prefill.inputs).toBeUndefined()
  })

  it('el tipo manda sobre el export: sin Híbrido / Eléctrico las celdas quedan apagadas aunque el prefill las traiga', () => {
    const pair = resolveDealerPairInputs(PARAMS, RATES, {
      vehicle_type: 'moto',
      hybrid_export_20: 1500,
      hybrid_export_40: 650,
    })
    expect(pair.vehicle_type).toBe('moto')
    expect(pair.hybrid_export_20).toBeNull()
    expect(pair.hybrid_export_40).toBeNull()

    const hybrid = resolveDealerPairInputs(PARAMS, RATES, {
      vehicle_type: 'hybrid',
    })
    expect(hybrid.hybrid_export_20).toBe(1200)
    expect(hybrid.hybrid_export_40).toBe(600)
  })
})

describe('el tipo de vehículo de punta a punta: guardar, abrir y recotizar', () => {
  const LINKS = {
    title: '2025 Toyota Corolla',
    exchange_mode: 'blue' as const,
    show_bob: true,
  }
  /** Una pareja con póliza por fórmula y valor tabla, del tipo dado. */
  const inputsOf = (type: DealerInputs['vehicle_type']): DealerInputs => ({
    ...defaultDealerInputs(PARAMS, RATES, 20),
    vehicle_type: type,
    dealer_price: 65000,
    table_value: 48000,
  })
  const types = ['moto', 'auto', 'usa_chile', 'hybrid'] as const

  it.each(types)(
    '%s: abrirla y guardarla otra vez sin tocar nada deja la misma fila',
    (type) => {
      const inputs = inputsOf(type)
      const quote = quoteOf(inputs)
      const prefill = buildDealerEditPrefill(
        quote as unknown as QuoteWithLinks,
        'blue',
      )
      const pair = resolveDealerPairInputs(PARAMS, RATES, prefill.inputs)
      expect(pair.vehicle_type).toBe(type)

      const original = dealerQuoteRow(inputs, computeDealerQuote(inputs), LINKS)
      const reopened = dealerPairRows(pair, LINKS, {
        pairId: 'p1',
        destination: null,
      })[20]
      expect(reopened).toEqual({
        ...original,
        dealer_pair_id: 'p1',
        dealer_destination: null,
      })
    },
  )

  it('USA → Chile no lleva lo que guardó en 0 (salvo el valor tabla, que vuelve del snapshot): reabre con la fórmula de su propia cotización', () => {
    const params = buildDealerPrefillParams(
      quoteOf(inputsOf('usa_chile')) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(params.get('vehicle_type')).toBe('usa_chile')
    expect(params.get('table_value')).toBe('48000')
    for (const k of [
      'gasoline_dp_factor',
      'ga_percent',
      'iva_percent',
      'ice_percent',
      'policy_garage_invoice',
      'policy_agencia',
      'policy_gas_and_sao',
      'policy_sales_invoice',
      'policy_storage',
    ]) {
      expect(params.has(k), k).toBe(false)
    }
    // Lo que el motor no apaga sí viaja: pasada a otro tipo, sale cotizada completa.
    for (const k of [
      'sure_percent',
      'flete',
      'gto_pto',
      'gto_garage',
      'utility',
    ]) {
      expect(params.has(k), k).toBe(true)
    }

    const reopened = throughTheUrl(params)
    expect(reopened.gasoline_dp_factor).toBe(PARAMS.quote_gasoline_dp_factor)
    expect(reopened.ga_percent).toBe(PARAMS.quote_ga_percent)
    expect(reopened.policy_agencia).toBe(PARAMS.quote_policy_agencia)

    // Mientras siga en USA → Chile, los mismos montos (nada se nacionaliza)...
    const original = computeDealerQuote(inputsOf('usa_chile'))
    const same = computeDealerQuote(dealerInputsOf(reopened, 20))
    expect(same.total_usd_blue).toBe(original.total_usd_blue)
    expect(same.nationalization_usd).toBe(0)

    // ...y pasada a Auto Gasolina, la nacionalización de la fórmula.
    const auto = {
      ...reopened,
      ...dealerVehicleTypeChange(reopened, 'auto', {
        depreciation: { usa: [], usa_moto: [], china: [], china_moto: [] },
        documentationDefault: PARAMS.quote_dealer_documentation,
        hybridExportDefaults: { 20: 1200, 40: 600 },
      }),
    }
    const full = computeDealerQuote(dealerInputsOf(auto, 20))
    expect(full.nationalization_usd).toBeGreaterThan(0)
  })

  it('la tarjeta y Compartir leen el tipo: documentación, export y nacionalización de cada uno', () => {
    const ctx = (type: DealerInputs['vehicle_type']) =>
      buildDealerCardContextFromQuote(
        quoteOf({ ...inputsOf(type), policy_manual_usd: 23000 }),
        { title: 'X', exchangeMode: 'blue' },
      )
    expect(ctx('hybrid')).toMatchObject({
      show_hybrid_export: true,
      hybrid_export_cost: 1200,
      documentation: 700,
      nationalization: 23000,
    })
    expect(ctx('auto')).toMatchObject({
      show_hybrid_export: false,
      hybrid_export_cost: 0,
      documentation: 700,
      nationalization: 23000,
    })
    expect(ctx('moto')).toMatchObject({
      show_hybrid_export: false,
      documentation: 0,
      nationalization: 23000,
    })
    expect(ctx('usa_chile')).toMatchObject({
      show_hybrid_export: false,
      documentation: 0,
      nationalization: 0,
    })
  })
})

describe('USA → Chile: el valor tabla que cargó el asesor se guarda y vuelve', () => {
  const inputsOf = (
    type: DealerInputs['vehicle_type'],
    tableValue = 48000,
  ): DealerInputs => ({
    ...defaultDealerInputs(PARAMS, RATES, 20),
    vehicle_type: type,
    dealer_price: 65000,
    table_value: tableValue,
  })
  const typeCtx = {
    depreciation: { usa: [], usa_moto: [], china: [], china_moto: [] },
    documentationDefault: PARAMS.quote_dealer_documentation,
    hybridExportDefaults: { 20: 1200, 40: 600 },
  }

  it('la columna sigue en 0 y el snapshot lleva el valor tabla de entrada', () => {
    const quote = quoteOf(inputsOf('usa_chile'))
    expect(quote.fob_or_msrp).toBe(0)
    expect(quote.constants_snapshot).toMatchObject({ table_value_input: 48000 })
  })

  it.each(['moto', 'auto', 'hybrid'] as const)(
    '%s: el snapshot no lleva la clave (el valor tabla ya está en la columna)',
    (type) => {
      expect(quoteOf(inputsOf(type)).constants_snapshot).not.toHaveProperty(
        'table_value_input',
      )
    },
  )

  it('USA → Chile sin valor tabla tampoco la lleva', () => {
    expect(
      quoteOf(inputsOf('usa_chile', 0)).constants_snapshot,
    ).not.toHaveProperty('table_value_input')
  })

  it('el prefill devuelve el valor tabla, y sigue sin llevar lo demás que el tipo guardó en 0', () => {
    const params = buildDealerPrefillParams(
      quoteOf(inputsOf('usa_chile')) as unknown as QuoteWithLinks,
      'blue',
    )
    expect(params.get('table_value')).toBe('48000')
    for (const k of [
      'gasoline_dp_factor',
      'ga_percent',
      'iva_percent',
      'ice_percent',
      'policy_agencia',
    ]) {
      expect(params.has(k), k).toBe(false)
    }
  })

  it('pasada a Auto sale como una Auto hecha desde cero con los mismos números (104.036)', () => {
    const reopened = throughTheUrl(
      buildDealerPrefillParams(
        quoteOf(inputsOf('usa_chile')) as unknown as QuoteWithLinks,
        'blue',
      ),
    )
    const auto = {
      ...reopened,
      ...dealerVehicleTypeChange(reopened, 'auto', typeCtx),
    }
    const fromScratch = computeDealerQuote({
      ...inputsOf('auto'),
      documentation: PARAMS.quote_dealer_documentation,
      hybrid_export_cost: null,
    })
    expect(computeDealerQuote(dealerInputsOf(auto, 20)).total_usd_blue).toBe(
      fromScratch.total_usd_blue,
    )
  })

  it('una guardada antes del arreglo (sin la clave) reabre con valor tabla 0', () => {
    const quote = quoteOf(inputsOf('usa_chile'))
    const { table_value_input: _gone, ...snapshot } =
      quote.constants_snapshot as Record<string, unknown>
    const params = buildDealerPrefillParams(
      { ...quote, constants_snapshot: snapshot } as unknown as QuoteWithLinks,
      'blue',
    )
    expect(params.has('table_value')).toBe(false)
    expect(throughTheUrl(params).table_value).toBe(0)
  })
})
