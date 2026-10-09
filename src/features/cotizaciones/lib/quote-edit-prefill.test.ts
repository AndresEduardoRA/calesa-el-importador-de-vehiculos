import { describe, expect, it } from 'vitest'
import {
  CHINA_CONSTANT_KEYS,
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import { buildChinaPrefillParams } from '@/features/cotizaciones/list/lib/prefill-params'
import { buildChinaEditPrefill } from '@/features/cotizaciones/lib/quote-edit-prefill'
import type { QuoteDetail } from '@/features/cotizaciones/types'

const INPUTS: ChinaInputs = {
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
  policy_manual_usd: null,
}

/** Sólo los campos que leen los constructores de prefill de China. */
function quoteFrom(inputs: ChinaInputs): QuoteDetail {
  const c = computeChinaQuote(inputs)
  return {
    china_snapshot: c.snapshot,
    show_bob: false,
    title: 'Unidad de prueba',
    catalog_vehicle_id: null,
    office_vehicle_id: null,
    vehicle: null,
    lead: null,
    kind: 'preliminary',
    invoice_number: null,
    invoice_url: null,
    invoice_amount_usd: null,
    invoice_date: null,
  } as unknown as QuoteDetail
}

describe('póliza manual — snapshot → params → prefill', () => {
  it('un snapshot con policy_manual: true emite policy_manual_usd y la edición lo conserva', () => {
    const quote = quoteFrom({ ...INPUTS, policy_manual_usd: 3210.55 })

    const params = buildChinaPrefillParams(quote, 'blue')
    expect(params.get('policy_manual_usd')).toBe('3210.55')

    expect(buildChinaEditPrefill(quote, 'blue').policy_manual_usd).toBe(3210.55)
  })

  it('un snapshot sin la marca no lo emite, aunque tenga policy_usd', () => {
    const quote = quoteFrom(INPUTS)

    expect(
      buildChinaPrefillParams(quote, 'blue').has('policy_manual_usd'),
    ).toBe(false)
    expect(buildChinaEditPrefill(quote, 'blue')).not.toHaveProperty(
      'policy_manual_usd',
    )
  })

  it('editar y recotizar con lo que sale del prefill reproduce el mismo total', () => {
    const original = { ...INPUTS, policy_manual_usd: 3210.55 }
    const quote = quoteFrom(original)
    const prefill = buildChinaEditPrefill(quote, 'blue')

    const rebuilt: ChinaInputs = {
      ...INPUTS,
      ...(prefill.constants ?? {}),
      fob_or_msrp: prefill.purchase_china ?? 0,
      transport: prefill.transport ?? 0,
      blue_dollar: prefill.blue_dollar ?? 0,
      official_dollar: prefill.official_dollar ?? 0,
      policy_manual_usd: prefill.policy_manual_usd ?? null,
    }

    const before = computeChinaQuote(original)
    const after = computeChinaQuote(rebuilt)
    expect(after.total_bob).toBe(before.total_bob)
    expect(after.total_usd).toBe(before.total_usd)
    expect(after.snapshot).toEqual(before.snapshot)
  })

  it('policy_manual_usd no es una constante de fórmula', () => {
    expect(Object.keys(CHINA_CONSTANT_KEYS)).not.toContain('policy_manual_usd')
  })
})
