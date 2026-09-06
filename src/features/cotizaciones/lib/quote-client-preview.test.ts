import { describe, expect, it } from 'vitest'
import {
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  chinaComputedForPreview,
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
}

describe('resolvePreviewControls', () => {
  it('usa: selector de 4 modos habilitado, cuenta especial soportada', () => {
    const controls = resolvePreviewControls('usa')
    expect(controls.exchangeMode.selectable).toBe(true)
    expect(controls.exchangeMode.default).toBe('both')
    expect(controls.specialAccountSupported).toBe(true)
  })

  it('china: selector oculto y fijo en "unified", sin cuenta especial', () => {
    const controls = resolvePreviewControls('china')
    expect(controls.exchangeMode.selectable).toBe(false)
    expect(controls.exchangeMode.default).toBe('unified')
    expect(controls.specialAccountSupported).toBe(false)
  })
})

describe('chinaComputedForPreview', () => {
  it('mapea los 3 totales de China a los campos computed_* de QuoteComputed', () => {
    const china = computeChinaQuote(CHINA_INPUTS)
    const preview = chinaComputedForPreview(china)

    expect(preview.computed_total_usd).toBe(china.total_usd)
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
