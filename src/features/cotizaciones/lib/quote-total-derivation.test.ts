import { describe, expect, it } from 'vitest'
import {
  computeQuote,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import { roundCardLine, sumCardLines } from './card-lines'
import { chinaSideCosts, usaSideCosts } from './quote-total-derivation'

/**
 * Corridas contra el motor DE VERDAD, no contra números recalculados acá.
 */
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

const CHINA_INPUTS: ChinaInputs = {
  fob_or_msrp: 27500,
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

describe('usaSideCosts', () => {
  it('es la suma de las líneas del lado EE. UU.; con la nacionalización (una fila, a dólar entero) da el total', () => {
    const computed = computeQuote(USA_INPUTS)
    expect(usaSideCosts(computed)).toBe(computed.lines.usa_side)
    expect(
      usaSideCosts(computed) +
        roundCardLine(computed.computed_tax_total + computed.computed_policy),
    ).toBe(computed.computed_total_usd)
  })
})

describe('chinaSideCosts', () => {
  it('incluye la compra además de los gastos del paralelo', () => {
    const computed = computeChinaQuote(CHINA_INPUTS)
    // Las líneas como las muestra la tarjeta: cada una a dólar entero.
    expect(chinaSideCosts(computed)).toBe(
      sumCardLines([
        CHINA_INPUTS.fob_or_msrp,
        CHINA_INPUTS.export_docs,
        computed.transfer,
        CHINA_INPUTS.crane,
        CHINA_INPUTS.transport,
        CHINA_INPUTS.deconsolidation,
        CHINA_INPUTS.land_transport,
        CHINA_INPUTS.logistics_commission,
        CHINA_INPUTS.entry_docs,
      ]),
    )
  })
})
