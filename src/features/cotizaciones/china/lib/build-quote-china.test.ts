import { describe, expect, it } from 'vitest'
import {
  chinaNominalTotalUsd,
  chinaQuoteRow,
  computeChinaQuote,
  type ChinaInputs,
} from './build-quote-china'

/**
 * Acotado a `chinaQuoteRow` — no una caracterización completa de
 * `computeChinaQuote` (fuera de alcance): solo confirma que el modo
 * `exchange_mode` se persiste intacto y no cambia ningún `computed_*`.
 */
const BASE_INPUTS: ChinaInputs = {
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

describe('chinaQuoteRow — exchange_mode', () => {
  it('"unified" no cambia ningún computed_*: persiste igual que "blue", solo cambia exchange_mode', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const blueRow = chinaQuoteRow(BASE_INPUTS, computed, {
      exchange_mode: 'blue',
    })
    const unifiedRow = chinaQuoteRow(BASE_INPUTS, computed, {
      exchange_mode: 'unified',
    })

    const { exchange_mode: blueMode, ...blueRest } = blueRow
    const { exchange_mode: unifiedMode, ...unifiedRest } = unifiedRow

    expect(blueMode).toBe('blue')
    expect(unifiedMode).toBe('unified')
    expect(unifiedRest).toEqual(blueRest)
  })

  it('sin links.exchange_mode, la fila persiste null', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const row = chinaQuoteRow(BASE_INPUTS, computed)
    expect(row.exchange_mode).toBeNull()
  })
})

describe('chinaNominalTotalUsd — el total "oficial" derivado', () => {
  it('la brecha contra el paralelo (total_usd) es exactamente policy_usd * (1 - oficial/paralelo)', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const nominal = chinaNominalTotalUsd(
      computed.snapshot as unknown as Record<string, unknown>,
    )
    const expectedGap =
      computed.snapshot.policy_usd *
      (1 - BASE_INPUTS.official_dollar / BASE_INPUTS.blue_dollar)

    expect(nominal - computed.snapshot.total_usd).toBeCloseTo(expectedGap, 6)
  })

  it('es la suma llana de los ocho componentes en dólares del snapshot', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const s = computed.snapshot
    const expected =
      s.purchase_china +
      s.export_docs +
      s.transfer +
      s.crane +
      s.transport +
      s.logistics_commission +
      s.entry_docs +
      s.policy_usd

    expect(
      chinaNominalTotalUsd(s as unknown as Record<string, unknown>),
    ).toBeCloseTo(expected, 6)
  })

  it('da 0 si al snapshot le faltan los campos (ej. filas sembradas a mano)', () => {
    expect(chinaNominalTotalUsd({ export_docs: 1500, crane: 1000 })).toBe(2500)
    expect(chinaNominalTotalUsd(null)).toBe(0)
  })
})
