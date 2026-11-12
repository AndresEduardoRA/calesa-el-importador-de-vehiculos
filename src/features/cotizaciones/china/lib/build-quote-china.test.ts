import { describe, expect, it } from 'vitest'
import type { ExchangeMode } from '@/features/cotizaciones/types'
import {
  chinaInputsFromSnapshot,
  chinaNominalTotalUsd,
  chinaPolicyManualError,
  chinaPricesError,
  chinaPurchase,
  chinaQuoteRow,
  computeChinaQuote,
  resolveNewChinaComponents,
  type ChinaInputs,
} from './build-quote-china'
import { buildChinaExportData } from './build-quote-china-export-data'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import { roundCardLine } from '@/features/cotizaciones/lib/card-lines'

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
  purchase_china: null,
  policy_manual_usd: null,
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
    // La póliza entra al total como la muestra la tarjeta: a dólar entero.
    const expectedGap =
      roundCardLine(computed.snapshot.policy_usd) *
      (1 - BASE_INPUTS.official_dollar / BASE_INPUTS.blue_dollar)

    // `total_usd` sale a centavos (Bs / paralelo): la identidad vale a 2 decimales.
    expect(nominal - computed.snapshot.total_usd).toBeCloseTo(expectedGap, 2)
  })

  it('es la suma de las diez líneas del snapshot, cada una a dólar entero (la regla de la tarjeta)', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const s = computed.snapshot
    const expected = [
      s.purchase_china,
      s.export_docs,
      s.transfer,
      s.crane,
      s.transport,
      s.deconsolidation,
      s.land_transport,
      s.logistics_commission,
      s.entry_docs,
      s.policy_usd,
    ].reduce((sum, v) => sum + roundCardLine(v), 0)

    expect(s.nominal_total_usd).toBe(expected)
    expect(chinaNominalTotalUsd(s as unknown as Record<string, unknown>)).toBe(
      expected,
    )
  })

  it('un snapshot anterior (sin nominal_total_usd) sigue con la suma llana de los diez componentes: no se recalcula', () => {
    const computed = computeChinaQuote(BASE_INPUTS)
    const { nominal_total_usd: _n, ...legacy } = computed.snapshot
    void _n
    const s = legacy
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
    ).toBeCloseTo(expected, 2)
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

describe('computeChinaQuote — póliza manual', () => {
  const MANUAL = 3210.55
  const manualInputs: ChinaInputs = {
    ...BASE_INPUTS,
    policy_manual_usd: MANUAL,
  }

  it('total_bob = compra·paralelo + extras·paralelo + manual·oficial', () => {
    const c = computeChinaQuote(manualInputs)
    // Las líneas como las muestra la tarjeta: cada una a dólar entero.
    const parallelLines = [
      BASE_INPUTS.fob_or_msrp,
      BASE_INPUTS.export_docs,
      c.transfer,
      BASE_INPUTS.crane,
      BASE_INPUTS.transport,
      BASE_INPUTS.deconsolidation,
      BASE_INPUTS.land_transport,
      BASE_INPUTS.logistics_commission,
      BASE_INPUTS.entry_docs,
    ].reduce((sum, v) => sum + roundCardLine(v), 0)
    const expected =
      parallelLines * BASE_INPUTS.blue_dollar +
      roundCardLine(MANUAL) * BASE_INPUTS.official_dollar

    expect(c.poliza_usd).toBe(MANUAL)
    expect(c.snapshot.policy_usd).toBe(MANUAL)
    expect(c.total_bob).toBeCloseTo(expected, 2)
  })

  it('no toca compra, transferencia ni ningún otro componente, y poliza se calcula igual', () => {
    const formula = computeChinaQuote(BASE_INPUTS)
    const manual = computeChinaQuote(manualInputs)
    const {
      policy_usd: _pf,
      total_usd: _tf,
      total_bob: _bf,
      nominal_total_usd: _nf,
      ...fRest
    } = formula.snapshot
    const {
      policy_usd: _pm,
      total_usd: _tm,
      total_bob: _bm,
      nominal_total_usd: _nm,
      policy_manual: _mark,
      ...mRest
    } = manual.snapshot
    void [_pf, _tf, _bf, _nf, _pm, _tm, _bm, _nm, _mark]

    expect(mRest).toEqual(fRest)
    expect(manual.transfer).toBe(formula.transfer)
    expect(manual.parallel_total).toBe(formula.parallel_total)
    expect(manual.poliza).toEqual(formula.poliza)
  })

  it('el snapshot lleva policy_manual: true, y constants_used no lo recoge', () => {
    const c = computeChinaQuote(manualInputs)
    expect(c.snapshot.policy_manual).toBe(true)
    expect(Object.keys(c.snapshot.constants_used).join()).not.toMatch(
      /policy_manual/,
    )
    expect(
      chinaInputsFromSnapshot(c.snapshot.constants_used),
    ).not.toHaveProperty('policy_manual_usd')
  })

  it('con póliza por fórmula el snapshot no lleva policy_manual y sus claves incluyen nominal_total_usd', () => {
    const c = computeChinaQuote(BASE_INPUTS)
    expect('policy_manual' in c.snapshot).toBe(false)
    expect(Object.keys(c.snapshot)).toEqual([
      'purchase_china',
      'export_docs',
      'transfer',
      'crane',
      'transport',
      'deconsolidation',
      'land_transport',
      'logistics_commission',
      'entry_docs',
      'policy_usd',
      'tc_paralelo',
      'tc_oficial',
      'total_usd',
      'total_bob',
      'nominal_total_usd',
      'constants_used',
    ])
    // Un cliente viejo que no manda el campo se comporta como null.
    const { policy_manual_usd: _omit, ...legacy } = BASE_INPUTS
    void _omit
    expect(computeChinaQuote(legacy as ChinaInputs).snapshot).toEqual(
      c.snapshot,
    )
  })

  it('la identidad nominal vs. paralelo sigue valiendo con póliza manual', () => {
    const c = computeChinaQuote(manualInputs)
    const nominal = chinaNominalTotalUsd(
      c.snapshot as unknown as Record<string, unknown>,
    )
    const gap =
      roundCardLine(MANUAL) *
      (1 - BASE_INPUTS.official_dollar / BASE_INPUTS.blue_dollar)
    expect(nominal - c.snapshot.total_usd).toBeCloseTo(gap, 2)
  })

  it('una póliza manual de 0 es manual (no cae a la fórmula)', () => {
    const c = computeChinaQuote({ ...BASE_INPUTS, policy_manual_usd: 0 })
    expect(c.poliza_usd).toBe(0)
    expect(c.snapshot.policy_manual).toBe(true)
  })
})

describe('chinaPolicyManualError', () => {
  it('acepta null, undefined, 0 y valores positivos', () => {
    expect(chinaPolicyManualError({ policy_manual_usd: null })).toBeNull()
    expect(
      chinaPolicyManualError({} as Pick<ChinaInputs, 'policy_manual_usd'>),
    ).toBeNull()
    expect(chinaPolicyManualError({ policy_manual_usd: 0 })).toBeNull()
    expect(chinaPolicyManualError({ policy_manual_usd: 1500.5 })).toBeNull()
  })

  it.each([
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    '100' as unknown as number,
  ])('rechaza %s con un mensaje legible', (v) => {
    expect(chinaPolicyManualError({ policy_manual_usd: v })).toMatch(
      /póliza manual/i,
    )
  })
})

describe('computeChinaQuote — MSRP y compra por separado', () => {
  const formula = computeChinaQuote(BASE_INPUTS)
  const bump = (n: number) => BASE_INPUTS.fob_or_msrp + n

  it('vinculado (purchase_china: null) da los mismos totales que cuando era un solo número', () => {
    // Reconstrucción con la fórmula de siempre: todo sobre un único precio.
    const policy = Math.round(
      (formula.poliza.computed_tax_total + formula.poliza.computed_policy) *
        100,
    )
    expect(formula.poliza_usd).toBeCloseTo(policy / 100, 2)
    // Las líneas como las muestra la tarjeta: la compra y los ocho componentes
    // paralelos a dólar entero, y la póliza al oficial, también a dólar entero.
    const expectedBob =
      formula.parallel_side * BASE_INPUTS.blue_dollar +
      roundCardLine(formula.poliza_usd) * BASE_INPUTS.official_dollar
    expect(formula.total_bob).toBeCloseTo(expectedBob, 2)
    expect(formula.snapshot.purchase_china).toBe(BASE_INPUTS.fob_or_msrp)
    // Fijar la compra igual al MSRP no cambia nada, salvo que no hay clave `msrp`.
    expect(
      computeChinaQuote({
        ...BASE_INPUTS,
        purchase_china: BASE_INPUTS.fob_or_msrp,
      }),
    ).toEqual(formula)
  })

  it('chinaPurchase: la fijada o, vinculada, el MSRP', () => {
    expect(chinaPurchase({ fob_or_msrp: 100, purchase_china: null })).toBe(100)
    expect(chinaPurchase({ fob_or_msrp: 100, purchase_china: 80 })).toBe(80)
    expect(chinaPurchase({ fob_or_msrp: 100, purchase_china: 0 })).toBe(0)
    // Un cliente viejo que no manda el campo queda vinculado.
    expect(chinaPurchase({ fob_or_msrp: 100 } as ChinaInputs)).toBe(100)
  })

  it('desvinculado: subir la compra mueve transferencia y total, no la póliza', () => {
    const c = computeChinaQuote({ ...BASE_INPUTS, purchase_china: bump(2000) })
    expect(c.poliza_usd).toBe(formula.poliza_usd)
    expect(c.poliza).toEqual(formula.poliza)
    expect(c.transfer).toBeGreaterThan(formula.transfer)
    expect(c.transfer).toBeCloseTo(
      (bump(2000) + BASE_INPUTS.export_docs) * BASE_INPUTS.transfer_percent,
      2,
    )
    expect(c.total_bob).toBeCloseTo(
      c.parallel_side * BASE_INPUTS.blue_dollar +
        roundCardLine(formula.poliza_usd) * BASE_INPUTS.official_dollar,
      2,
    )
    expect(c.total_bob).toBeGreaterThan(formula.total_bob)
    expect(c.snapshot.purchase_china).toBe(bump(2000))
  })

  it('desvinculado: subir el MSRP mueve la póliza, no la compra ni la transferencia', () => {
    const base = computeChinaQuote({ ...BASE_INPUTS, purchase_china: 8000 })
    const c = computeChinaQuote({
      ...BASE_INPUTS,
      fob_or_msrp: bump(3000),
      purchase_china: 8000,
    })
    expect(c.poliza_usd).toBeGreaterThan(base.poliza_usd)
    expect(c.snapshot.purchase_china).toBe(8000)
    expect(c.transfer).toBe(base.transfer)
    expect(c.parallel_total).toBe(base.parallel_total)
    // La diferencia del total es sólo la póliza, al oficial.
    expect(c.total_bob - base.total_bob).toBeCloseTo(
      (roundCardLine(c.poliza_usd) - roundCardLine(base.poliza_usd)) *
        BASE_INPUTS.official_dollar,
      1,
    )
  })

  it('vinculado: subir el MSRP mueve la póliza y la compra juntas', () => {
    const c = computeChinaQuote({ ...BASE_INPUTS, fob_or_msrp: bump(3000) })
    expect(c.poliza_usd).toBeGreaterThan(formula.poliza_usd)
    expect(c.snapshot.purchase_china).toBe(bump(3000))
    expect(c.transfer).toBeGreaterThan(formula.transfer)
  })

  it('póliza manual: el MSRP no la mueve', () => {
    const a = computeChinaQuote({
      ...BASE_INPUTS,
      purchase_china: 8000,
      policy_manual_usd: 2500,
    })
    const b = computeChinaQuote({
      ...BASE_INPUTS,
      fob_or_msrp: bump(5000),
      purchase_china: 8000,
      policy_manual_usd: 2500,
    })
    expect(b.poliza_usd).toBe(2500)
    expect(b.total_bob).toBe(a.total_bob)
    expect(b.transfer).toBe(a.transfer)
  })

  it('snapshot: sin msrp cuando compra = MSRP; con msrp cuando difieren', () => {
    expect('msrp' in formula.snapshot).toBe(false)
    const c = computeChinaQuote({ ...BASE_INPUTS, purchase_china: 8000 })
    expect(c.snapshot.msrp).toBe(BASE_INPUTS.fob_or_msrp)
    expect(c.snapshot.purchase_china).toBe(8000)
  })

  it('la columna quotes.fob_or_msrp es la compra, no el MSRP', () => {
    const inputs = { ...BASE_INPUTS, purchase_china: 8000 }
    const row = chinaQuoteRow(inputs, computeChinaQuote(inputs))
    expect(row.fob_or_msrp).toBe(8000)
    const linked = chinaQuoteRow(BASE_INPUTS, formula)
    expect(linked.fob_or_msrp).toBe(BASE_INPUTS.fob_or_msrp)
  })

  it('la identidad nominal vs. paralelo sigue valiendo desvinculado', () => {
    const c = computeChinaQuote({ ...BASE_INPUTS, purchase_china: 8000 })
    const nominal = chinaNominalTotalUsd(
      c.snapshot as unknown as Record<string, unknown>,
    )
    expect(nominal).toBeGreaterThan(0)
    expect(nominal - c.snapshot.total_usd).toBeCloseTo(
      c.snapshot.policy_usd *
        (1 - BASE_INPUTS.official_dollar / BASE_INPUTS.blue_dollar),
      1,
    )
  })

  it('un cliente viejo que no manda purchase_china calcula igual que vinculado', () => {
    const { purchase_china: _omit, ...legacy } = BASE_INPUTS
    void _omit
    expect(computeChinaQuote(legacy as ChinaInputs)).toEqual(formula)
  })
})

describe('chinaPricesError', () => {
  const ok = {
    fob_or_msrp: 10000,
    purchase_china: null,
    policy_manual_usd: null,
  }

  it('acepta los casos válidos', () => {
    expect(chinaPricesError(ok)).toBeNull()
    expect(chinaPricesError({ ...ok, purchase_china: 8000 })).toBeNull()
    // MSRP en 0 sólo vale con póliza manual: la fórmula no depende de nada.
    expect(
      chinaPricesError({ ...ok, fob_or_msrp: 0, policy_manual_usd: 900 }),
    ).toBeNull()
    expect(
      chinaPricesError({ ...ok, fob_or_msrp: 0, policy_manual_usd: 0 }),
    ).toBeNull()
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, '5' as unknown as number])(
    'rechaza un MSRP %s',
    (v) => {
      expect(chinaPricesError({ ...ok, fob_or_msrp: v })).toMatch(/MSRP/)
    },
  )

  it('rechaza un MSRP en 0 con póliza por fórmula', () => {
    expect(chinaPricesError({ ...ok, fob_or_msrp: 0 })).toMatch(/MSRP.*0/)
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])(
    'rechaza una compra fijada %s',
    (v) => {
      expect(chinaPricesError({ ...ok, purchase_china: v })).toMatch(/compra/i)
    },
  )
})

describe('buildChinaExportData — tarjeta del cliente, desagregada', () => {
  // Con BASE_INPUTS los diez componentes son > 0: 3 (grupo 1) + 6 (grupo 2) +
  // 1 (póliza) = 10 filas, en los tres grupos.
  const computed = computeChinaQuote(BASE_INPUTS)
  const data = buildChinaExportData({
    quoteId: 'q1',
    date: '17 de septiembre de 2026',
    title: 'BYD SONG PLUS',
    asesor: 'Miguel Torrez',
    snapshot: computed.snapshot as unknown as Record<string, unknown>,
  })

  it('tiene tres grupos, con el tipoCambio/plazo esperado de cada uno', () => {
    expect(data.groups).toHaveLength(3)
    expect(data.groups[0]).toMatchObject({
      tipoCambio: 'Paralelo',
      plazo: '1er pago',
    })
    expect(data.groups[1]).toMatchObject({
      tipoCambio: 'Paralelo',
      plazo: '2do pago',
    })
    expect(data.groups[2]).toMatchObject({
      tipoCambio: 'Oficial/Flex',
      plazo: '4 meses',
    })
  })

  it('grupo 1 (1er pago): compra, documentos de exportación y transferencia, con sus labels y descripciones TAL CUAL la imagen aprobada', () => {
    expect(
      data.groups[0]?.items.map((it) => [it.label, it.description]),
    ).toEqual([
      ['COMPRA EN CHINA', 'Precio de compra en China'],
      ['DOCUMENTOS DE EXPORTACIÓN', 'Documentos de exportacion China'],
      ['TRANSFERENCIA A CHINA', 'Comisión + 4% (transferencia a China)'],
    ])
  })

  it('grupo 2 (2do pago): las seis filas desagregadas, con sus labels y descripciones TAL CUAL la imagen aprobada (typos incluidos)', () => {
    expect(
      data.groups[1]?.items.map((it) => [it.label, it.description]),
    ).toEqual([
      ['GRUA', 'Traslado al puerto (China)'],
      ['TRANSPORTE MARITIMO', 'CHINA / CHILE - IQUIQUE'],
      ['DESCONSOLIDACION', 'Cargos de manipuleo / Contenedor'],
      ['TRANSPORTE TERRESTRE', 'CHILE - IQUIQUE / BOLIVIA - CBBA'],
      ['COMISION', 'Servicio de logistica'],
      ['DOCUMENTOS DE INGRESO', 'Facturas y documento de ingreso'],
    ])
  })

  it('grupo 3 (póliza): una sola fila', () => {
    expect(data.groups[2]?.items).toEqual([
      {
        label: 'PÓLIZA',
        value: computed.snapshot.policy_usd,
        description: 'Costo de la Póliza y gastos aduaneros',
      },
    ])
  })

  it('un snapshot viejo sin deconsolidation/land_transport deja el grupo 2 en cuatro filas, sin huecos ni ceros', () => {
    // Snapshot de antes de que existieran estos dos componentes: no lleva
    // las claves (ni en 0 — directamente ausentes, como escribe el motor
    // viejo).
    const oldSnapshot = {
      purchase_china: 10000,
      export_docs: 200,
      transfer: 510,
      crane: 300,
      transport: 400,
      logistics_commission: 500,
      entry_docs: 100,
      policy_usd: 1000,
      tc_paralelo: 12.6,
      tc_oficial: 12.26,
      total_usd: 12000,
      total_bob: 151200,
    }
    const oldData = buildChinaExportData({
      quoteId: 'q-old',
      date: '1 de enero de 2026',
      title: 'BYD F3 (viejo)',
      asesor: 'Miguel Torrez',
      snapshot: oldSnapshot,
    })

    expect(oldData.groups[1]?.items).toHaveLength(4)
    expect(oldData.groups[1]?.items.map((it) => it.label)).toEqual([
      'GRUA',
      'TRANSPORTE MARITIMO',
      'COMISION',
      'DOCUMENTOS DE INGRESO',
    ])
  })
})

describe('computeChinaQuote — el total es la suma de las líneas de la tarjeta', () => {
  // MSRP = compra = 20.015, con los parámetros del seed (docs/DECISIONES.md,
  // 2026-11-11): la transferencia (860,60) y la póliza (4.002,60) llevan
  // centavos y las dos suben al redondear. Las líneas de la tarjeta suman
  // 30.579; el motor anterior daba 30.578.
  const SEED: ChinaInputs = {
    fob_or_msrp: 20015,
    blue_dollar: 12,
    official_dollar: 11.9,
    gasoline_dp_factor: 1,
    export_docs: 1500,
    transfer_percent: 0.04,
    crane: 1000,
    transport: 0,
    deconsolidation: 900,
    land_transport: 600,
    logistics_commission: 1000,
    entry_docs: 700,
    sure_percent: 0.02,
    flete: 900,
    gto_pto: 35,
    gto_garage: 200,
    utility: 20,
    ga_percent: 0,
    iva_percent: 0.1494,
    ice_percent: 0,
    policy_garage_invoice: 100,
    policy_agencia: 150,
    policy_gas_and_sao: 70,
    policy_sales_invoice: 300,
    policy_storage: 160,
    purchase_china: null,
    policy_manual_usd: null,
  }

  function cardSum(
    c: ReturnType<typeof computeChinaQuote>,
    mode: ExchangeMode,
  ) {
    const ctx = buildChinaCardContext({
      date: '2026-11-11',
      title: 't',
      asesor: 'Ana Perez',
      snapshot: c.snapshot as unknown as Record<string, unknown>,
      exchangeMode: mode,
    })
    const lines = [
      ctx.purchase_china,
      ctx.export_docs,
      ctx.transfer,
      ctx.crane,
      ctx.transport,
      ctx.deconsolidation,
      ctx.land_transport,
      ctx.logistics_commission,
      ctx.entry_docs,
      ctx.policy_usd,
    ].reduce<number>((sum, v) => sum + roundCardLine(v ?? 0), 0)
    return { ctx, lines }
  }

  it('Oficial y Unificado: total = suma de las líneas redondeadas (30.579, antes 30.578)', () => {
    // Unificado: el oficial que ve el motor es el paralelo (engineOfficialDollar).
    const unified = computeChinaQuote({ ...SEED, official_dollar: 12 })
    const official = computeChinaQuote(SEED)

    expect(cardSum(unified, 'unified').lines).toBe(30579)
    expect(cardSum(unified, 'unified').ctx.total_usd_display).toBe(30579)
    expect(unified.total_usd).toBe(30579)
    expect(unified.total_bob).toBe(366948)

    expect(cardSum(official, 'official').lines).toBe(30579)
    expect(cardSum(official, 'official').ctx.total_usd_display).toBe(30579)
  })

  it('Paralelo y Ambos: la póliza va al oficial y el total es Bs / paralelo, sobre las mismas líneas', () => {
    const c = computeChinaQuote(SEED)
    expect(c.total_bob).toBeCloseTo(
      c.parallel_side * 12 + roundCardLine(c.poliza_usd) * 11.9,
      2,
    )
    for (const mode of ['blue', 'both'] as const) {
      expect(cardSum(c, mode).ctx.total_usd_display).toBeCloseTo(
        c.total_bob / 12,
        2,
      )
    }
  })
})
