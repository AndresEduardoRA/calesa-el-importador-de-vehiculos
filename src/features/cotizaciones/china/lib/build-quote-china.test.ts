import { describe, expect, it } from 'vitest'
import {
  chinaInputsFromSnapshot,
  chinaNominalTotalUsd,
  chinaQuoteRow,
  computeChinaQuote,
  resolveNewChinaComponents,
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

  it('es la suma llana de los diez componentes en dólares del snapshot', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const s = computed.snapshot
    const expected =
      s.purchase_china +
      s.export_docs +
      s.transfer +
      s.crane +
      s.transport +
      s.deconsolidation +
      s.land_transport +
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

  it('un snapshot viejo sin desconsolidación/transporte terrestre resuelve esas dos a 0, no a NaN ni al default global (900/600)', () => {
    // Snapshot real de ANTES de que existieran estos dos componentes: no
    // lleva las claves. `chinaNominalTotalUsd` no debe inventarlas.
    const oldSnapshot = {
      purchase_china: 10000,
      export_docs: 200,
      transfer: 510,
      crane: 300,
      transport: 400,
      logistics_commission: 500,
      entry_docs: 100,
      policy_usd: 1000,
    }
    expect(chinaNominalTotalUsd(oldSnapshot)).toBe(
      10000 + 200 + 510 + 300 + 400 + 500 + 100 + 1000,
    )
  })
})

describe('chinaInputsFromSnapshot — constants_used sin las claves nuevas', () => {
  it('no revienta y simplemente omite deconsolidation/land_transport (quedan en el default global al recotizar)', () => {
    const oldConstantsUsed = {
      quote_china_export_docs: 200,
      quote_china_crane: 300,
      quote_china_logistics_commission: 500,
      quote_china_entry_docs: 100,
    }
    const out = chinaInputsFromSnapshot(oldConstantsUsed)
    expect(out.export_docs).toBe(200)
    expect(out.deconsolidation).toBeUndefined()
    expect(out.land_transport).toBeUndefined()
  })
})

describe('resolveNewChinaComponents', () => {
  it('sin constants (cotización nueva): {} — que gane el default global', () => {
    expect(resolveNewChinaComponents(undefined)).toEqual({})
  })

  it('constants de una cotización vieja sin las claves nuevas: resuelve a 0, no al default global', () => {
    const oldConstants = { export_docs: 200, crane: 300 }
    expect(resolveNewChinaComponents(oldConstants)).toEqual({
      deconsolidation: 0,
      land_transport: 0,
    })
  })

  it('constants que SÍ traen las claves nuevas (cotización ya con este componente): las respeta', () => {
    const constants = { deconsolidation: 950, land_transport: 650 }
    expect(resolveNewChinaComponents(constants)).toEqual({
      deconsolidation: 950,
      land_transport: 650,
    })
  })
})

describe('computeChinaQuote — desconsolidación y transporte terrestre', () => {
  it('las dos suman a parallel_total y al total, igual que grúa/transporte', () => {
    const withZero = computeChinaQuote({
      ...BASE_INPUTS,
      deconsolidation: 0,
      land_transport: 0,
    })
    const withValues = computeChinaQuote(BASE_INPUTS)

    expect(withValues.parallel_total - withZero.parallel_total).toBeCloseTo(
      BASE_INPUTS.deconsolidation + BASE_INPUTS.land_transport,
      6,
    )
    expect(withValues.total_bob).toBeGreaterThan(withZero.total_bob)
  })

  it('un valor en 0 se conserva en el snapshot (no desaparece el campo)', () => {
    const computed = computeChinaQuote({
      ...BASE_INPUTS,
      deconsolidation: 0,
      land_transport: 0,
    })
    expect(computed.snapshot.deconsolidation).toBe(0)
    expect(computed.snapshot.land_transport).toBe(0)
  })
})
