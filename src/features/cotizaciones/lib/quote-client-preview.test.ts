import { describe, expect, it } from 'vitest'
import { fmtUsd } from '@/lib/utils'
import {
  chinaNominalTotalUsd,
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  computeQuote,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  chinaComputedForPreview,
  describeExchangeModes,
  resolvePreviewControls,
} from './quote-client-preview'

const CHINA_INPUTS: ChinaInputs = {
  fob_or_msrp: 10000,
  blue_dollar: 12.6,
  official_dollar: 12.26,
  gasoline_dp_factor: 0.8,
  export_docs: 200,
  transfer_percent: 0.05,
  crane: 300,
  transport: 400,
  deconsolidation: 900,
  land_transport: 600,
  logistics_commission: 500,
  entry_docs: 100,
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
  purchase_china: null,
  policy_manual_usd: null,
}

describe('resolvePreviewControls', () => {
  it('usa: selector de 4 modos habilitado, cuenta especial soportada', () => {
    const controls = resolvePreviewControls('usa')
    expect(controls.exchangeMode.selectable).toBe(true)
    expect(controls.exchangeMode.default).toBe('both')
    expect(controls.specialAccountSupported).toBe(true)
  })

  it('china: selector de 4 modos habilitado, default paralelo, sin cuenta especial', () => {
    const controls = resolvePreviewControls('china')
    expect(controls.exchangeMode.selectable).toBe(true)
    expect(controls.exchangeMode.default).toBe('blue')
    expect(controls.specialAccountSupported).toBe(false)
  })
})

describe('chinaComputedForPreview', () => {
  it('mapea el total oficial (derivado, no china.total_usd) y los otros dos totales de China a QuoteComputed', () => {
    const china = computeChinaQuote(CHINA_INPUTS)
    const preview = chinaComputedForPreview(china)

    expect(preview.computed_total_usd).toBe(
      chinaNominalTotalUsd(
        china.snapshot as unknown as Record<string, unknown>,
      ),
    )
    // El paralelo (`total_usd`) es un número distinto del oficial derivado:
    // si acá se leyera `china.total_usd`, el modo "official" de la vista
    // previa mostraría el paralelo mal etiquetado — el bug de este cambio.
    expect(preview.computed_total_usd).not.toBe(china.total_usd)
    expect(preview.computed_total_usd_blue).toBe(china.total_usd_blue)
    expect(preview.computed_total_bob).toBe(china.total_bob)
  })

  it('fuerza la garantía de participación a 0 (China no la tiene)', () => {
    const china = computeChinaQuote(CHINA_INPUTS)
    const preview = chinaComputedForPreview(china)

    expect(preview.computed_participation_guarantee).toBe(0)
  })

  it('preserva sin tocar el resto de los campos de la póliza (CIF, impuestos)', () => {
    const china = computeChinaQuote(CHINA_INPUTS)
    const preview = chinaComputedForPreview(china)

    expect(preview.computed_cif).toBe(china.poliza.computed_cif)
    expect(preview.computed_tax_total).toBe(china.poliza.computed_tax_total)
    expect(preview.computed_policy).toBe(china.poliza.computed_policy)
  })

  it('la garantía de China es siempre 0 aunque total_usd/total_usd_blue coincidan', () => {
    const china = computeChinaQuote(CHINA_INPUTS)
    expect(china.total_usd_blue).toBe(china.total_usd)
    const preview = chinaComputedForPreview(china)
    expect(preview.computed_participation_guarantee).toBe(0)
  })
})

const USA_INPUTS: QuoteInputs = {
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

describe('describeExchangeModes', () => {
  it('devuelve los 4 modos, en el orden del selector', () => {
    const modes = describeExchangeModes(computeQuote(USA_INPUTS))
    expect(modes.map((m) => m.mode)).toEqual([
      'official',
      'blue',
      'unified',
      'both',
    ])
  })

  // Antes decía «unificado muestra el MISMO monto que paralelo»: era cierto
  // mientras Unificado sólo relabelaba. Ahora el motor ve oficial = paralelo, y
  // el total es la suma de las líneas (`computed_total_usd`), distinto del
  // total paralelo cuando los dos dólares difieren.
  it('unificado muestra la SUMA de las líneas, no el total paralelo', () => {
    const computed = computeQuote(USA_INPUTS)
    const modes = describeExchangeModes(computed)
    const blue = modes.find((m) => m.mode === 'blue')
    const unified = modes.find((m) => m.mode === 'unified')

    expect(unified?.shows).toContain(fmtUsd(computed.computed_total_usd))
    expect(unified?.shows).not.toContain(
      fmtUsd(computed.computed_total_usd_blue),
    )
    expect(blue?.shows).toContain(fmtUsd(computed.computed_total_usd_blue))
    expect(unified?.note).toContain('suma de las líneas')
    expect(unified?.note).not.toContain('No es un tipo de cambio nuevo')
  })

  it('el monto que muestra Unificado es el total paralelo del motor con oficial = paralelo', () => {
    const coerced = computeQuote({
      ...USA_INPUTS,
      official_dollar: USA_INPUTS.blue_dollar,
    })
    const unified = describeExchangeModes(computeQuote(USA_INPUTS)).find(
      (m) => m.mode === 'unified',
    )
    expect(unified?.shows).toContain(fmtUsd(coerced.computed_total_usd_blue))
  })

  it('oficial y paralelo son montos distintos (si no, no habría nada que explicar)', () => {
    const computed = computeQuote(USA_INPUTS)
    expect(computed.computed_total_usd).not.toBe(
      computed.computed_total_usd_blue,
    )
    const modes = describeExchangeModes(computed)
    expect(modes.find((m) => m.mode === 'official')?.shows).toContain(
      fmtUsd(computed.computed_total_usd),
    )
  })

  it('"ambos" nombra los dos montos', () => {
    const computed = computeQuote(USA_INPUTS)
    const both = describeExchangeModes(computed).find((m) => m.mode === 'both')

    expect(both?.shows).toContain(fmtUsd(computed.computed_total_usd))
    expect(both?.shows).toContain(fmtUsd(computed.computed_total_usd_blue))
  })

  it('ningún modo cita un total en bolivianos: el modo no lo mueve', () => {
    const computed = computeQuote(USA_INPUTS)
    for (const m of describeExchangeModes(computed)) {
      expect(`${m.shows} ${m.note ?? ''}`).not.toContain('Bs')
    }
  })
})
