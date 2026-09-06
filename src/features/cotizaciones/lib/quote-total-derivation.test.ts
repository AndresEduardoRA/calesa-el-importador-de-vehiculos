import { describe, expect, it } from 'vitest'
import {
  computeQuote,
  type QuoteComputed,
  type QuoteInputs,
} from '@/features/cotizaciones/usa/lib/build-quote-usa'
import {
  computeChinaQuote,
  type ChinaComputed,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import {
  buildTotalsDerivation,
  chinaSideCosts,
  formatAdditiveUsd,
  usaSideCosts,
  type DerivationStep,
  type DerivationToken,
  type DerivationValueToken,
  type QuoteTotalsDerivation,
} from './quote-total-derivation'

/**
 * El desglose se arma corriendo los motores DE VERDAD: si mañana cambia la
 * fórmula, estos tests se rompen — que es exactamente lo que se quiere de una
 * pantalla que dice "de acá sale este número".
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

function usaDerivation(patch: Partial<QuoteInputs> = {}): {
  inputs: QuoteInputs
  computed: QuoteComputed
  derivation: QuoteTotalsDerivation
} {
  const inputs = { ...USA_INPUTS, ...patch }
  const computed = computeQuote(inputs)
  return {
    inputs,
    computed,
    derivation: buildTotalsDerivation({ source: 'usa', inputs, computed }),
  }
}

function chinaDerivation(patch: Partial<ChinaInputs> = {}): {
  inputs: ChinaInputs
  computed: ChinaComputed
  derivation: QuoteTotalsDerivation
} {
  const inputs = { ...CHINA_INPUTS, ...patch }
  const computed = computeChinaQuote(inputs)
  return {
    inputs,
    computed,
    derivation: buildTotalsDerivation({ source: 'china', inputs, computed }),
  }
}

function allSteps(derivation: QuoteTotalsDerivation): DerivationStep[] {
  return derivation.totals.flatMap((t) => t.steps)
}

function valueTokens(
  derivation: QuoteTotalsDerivation,
): DerivationValueToken[] {
  return allSteps(derivation).flatMap((s) => [
    ...s.line.filter((t): t is DerivationValueToken => t.kind === 'value'),
    ...(s.result ? [s.result] : []),
  ])
}

function step(derivation: QuoteTotalsDerivation, id: string): DerivationStep {
  const found = allSteps(derivation).find((s) => s.id === id)
  if (!found) {
    throw new Error(`paso "${id}" ausente`)
  }
  return found
}

/** `fmtUsd`/`fmtBob` no llevan decimales, así que el entero se recupera exacto. */
function parseAmount(formatted: string): number {
  return Number(formatted.replace(/[^0-9-]/g, ''))
}

/** Los sumandos de una línea aditiva, tal cual se muestran. */
function addends(s: DerivationStep): number[] {
  return s.line
    .filter((t): t is DerivationValueToken => t.kind === 'value')
    .map((t) => parseAmount(t.formatted))
}

function sourcesOf(tokens: readonly DerivationValueToken[]): string[] {
  return tokens.map((t) => t.source)
}

describe('formatAdditiveUsd', () => {
  it('las partes formateadas suman exactamente el total redondeado', () => {
    const parts = [0.5, 0.5, 0.5]
    const out = formatAdditiveUsd(parts, 1.5)
    expect(out.reduce((a, b) => a + b, 0)).toBe(Math.round(1.5))
  })

  it('reparte también cuando hay que restar', () => {
    const parts = [0.6, 0.6, 0.6]
    const out = formatAdditiveUsd(parts, 1.8)
    expect(out.reduce((a, b) => a + b, 0)).toBe(2)
  })

  it('todo en cero no produce NaN', () => {
    const out = formatAdditiveUsd([0, 0], 0)
    expect(out).toEqual([0, 0])
  })

  it('sin partes devuelve una lista vacía, sin tocar el total', () => {
    expect(formatAdditiveUsd([], 100)).toEqual([])
  })

  it('cada parte se aparta a lo sumo 1 USD de su propio redondeo', () => {
    const parts = [10.5, 20.5, 30.5, 40.5]
    const total = parts.reduce((a, b) => a + b, 0)
    const out = formatAdditiveUsd(parts, total)
    out.forEach((v, i) => {
      expect(Math.abs(v - Math.round(parts[i] ?? 0))).toBeLessThanOrEqual(1)
    })
    expect(out.reduce((a, b) => a + b, 0)).toBe(Math.round(total))
  })
})

describe('buildTotalsDerivation — USA, procedencia de cada número', () => {
  it('cada resultado es el campo del motor que dice ser', () => {
    const { computed, derivation } = usaDerivation()

    expect(step(derivation, 'fob_base').result?.value).toBe(
      computed.breakdown.fob_base,
    )
    expect(step(derivation, 'insurance').result?.value).toBe(
      computed.breakdown.insurance,
    )
    expect(step(derivation, 'cif').result?.value).toBe(computed.computed_cif)
    expect(step(derivation, 'ga').result?.value).toBe(computed.computed_tax_ga)
    expect(step(derivation, 'ice').result?.value).toBe(
      computed.computed_tax_ice,
    )
    expect(step(derivation, 'iva').result?.value).toBe(
      computed.computed_tax_iva,
    )
    expect(step(derivation, 'taxes').result?.value).toBe(
      computed.computed_tax_total,
    )
    expect(step(derivation, 'policy').result?.value).toBe(
      computed.computed_policy,
    )
    expect(step(derivation, 'total_usd').result?.value).toBe(
      computed.computed_total_usd,
    )
  })

  it('el seguro sale del FOB YA ajustado, no del valor de tabla original', () => {
    const { inputs, computed, derivation } = usaDerivation()
    const s = step(derivation, 'insurance')
    const operands = s.line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )

    expect(operands[0]?.value).toBe(computed.breakdown.fob_base)
    expect(operands[0]?.value).not.toBe(inputs.fob_or_msrp)
    expect(operands[1]?.value).toBe(inputs.sure_percent)
    expect(s.note).toContain('YA ajustado')
  })

  it('ICE e IVA se muestran sobre CIF + GA, no sobre el CIF solo', () => {
    const { computed, derivation } = usaDerivation()

    for (const id of ['ice', 'iva']) {
      const operands = step(derivation, id).line.filter(
        (t): t is DerivationValueToken => t.kind === 'value',
      )
      expect(sourcesOf(operands).slice(0, 2)).toEqual([
        'computed_cif',
        'computed_tax_ga',
      ])
      expect(operands[0]?.value).toBe(computed.computed_cif)
      expect(operands[1]?.value).toBe(computed.computed_tax_ga)
    }
    expect(step(derivation, 'ice').note).toContain('GA ya sumado')
  })

  it('el GA es el único que sale del CIF solo', () => {
    const { computed, derivation } = usaDerivation()
    const operands = step(derivation, 'ga').line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )
    expect(sourcesOf(operands)).toEqual(['computed_cif', 'ga_percent'])
    expect(operands[0]?.value).toBe(computed.computed_cif)
  })

  it('los porcentajes son los que recibió el motor, no los del borrador', () => {
    // `defaultInputs` cae en 0.15 cuando el param falta: el desglose tiene que
    // mostrar el que se usó, no el que podría faltar en `values`.
    const { derivation } = usaDerivation({
      participation_guarantee_percent: 0.2,
    })
    const operands = step(derivation, 'guarantee').line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )
    expect(operands[1]?.value).toBe(0.2)
    expect(operands[1]?.formatted).toBe('20%')
  })

  it('sólo `usa_side_costs` puede ser un valor derivado', () => {
    const { derivation } = usaDerivation()
    const derived = valueTokens(derivation).filter(
      (t) => t.origin === 'derived',
    )
    expect(new Set(sourcesOf(derived))).toEqual(new Set(['usa_side_costs']))
  })

  it('ningún monto formateado sale NaN, Infinity ni vacío', () => {
    const { derivation } = usaDerivation()
    for (const t of valueTokens(derivation)) {
      expect(Number.isFinite(t.value)).toBe(true)
      expect(t.formatted).not.toMatch(/NaN|Infinity|—/)
      expect(t.formatted.length).toBeGreaterThan(0)
    }
  })

  it('todo paso tiene etiqueta y nota', () => {
    const { derivation } = usaDerivation()
    for (const s of allSteps(derivation)) {
      expect(s.label.length).toBeGreaterThan(0)
      expect(s.note.length).toBeGreaterThan(0)
    }
  })
})

describe('buildTotalsDerivation — USA, las sumas cierran a la vista', () => {
  it.each(['cif', 'taxes', 'policy', 'usa_side', 'total_usd'])(
    'la línea "%s" suma exactamente su resultado',
    (id) => {
      const { derivation } = usaDerivation()
      const s = step(derivation, id)
      const sum = addends(s).reduce((a, b) => a + b, 0)
      expect(sum).toBe(parseAmount(s.result?.formatted ?? ''))
    },
  )

  it('cierra también con montos que fuerzan arrastre de redondeo', () => {
    const { derivation } = usaDerivation({ fob_or_msrp: 12345.67 })
    for (const id of ['cif', 'taxes', 'usa_side', 'total_usd']) {
      const s = step(derivation, id)
      expect(addends(s).reduce((a, b) => a + b, 0)).toBe(
        parseAmount(s.result?.formatted ?? ''),
      )
    }
  })

  it('`usa_side_costs` es lo que el total menos impuestos y póliza', () => {
    const { computed } = usaDerivation()
    expect(
      usaSideCosts(computed) +
        computed.computed_tax_total +
        computed.computed_policy,
    ).toBeCloseTo(computed.computed_total_usd, 2)
  })
})

describe('buildTotalsDerivation — USA, el total en bolivianos', () => {
  it('las dos patas no llevan resultado: no hay suma en Bs que pueda no cerrar', () => {
    const { derivation } = usaDerivation()
    expect(step(derivation, 'leg_parallel').result).toBeUndefined()
    expect(step(derivation, 'leg_official').result).toBeUndefined()
  })

  it('cada pata lleva su propio tipo de cambio', () => {
    const { inputs, derivation } = usaDerivation()
    const parallel = step(derivation, 'leg_parallel').line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )
    const official = step(derivation, 'leg_official').line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )

    expect(sourcesOf(parallel)).toContain('blue_dollar')
    expect(parallel.at(-1)?.value).toBe(inputs.blue_dollar)
    expect(sourcesOf(official)).toContain('official_dollar')
    expect(official.at(-1)?.value).toBe(inputs.official_dollar)
    expect(sourcesOf(official)).toContain('computed_tax_total')
    expect(sourcesOf(official)).toContain('computed_policy')
  })

  it('explica que no hay un solo tipo de cambio aplicado a todo', () => {
    const { derivation } = usaDerivation()
    expect(step(derivation, 'two_rates').note).toContain(
      'No es un solo tipo de cambio',
    )
  })

  it('el total en Bs es el del motor, no una suma de patas redondeadas', () => {
    const { computed, derivation } = usaDerivation()
    const bob = derivation.totals.find((t) => t.id === 'bob')
    expect(parseAmount(bob?.formatted ?? '')).toBe(
      Math.round(computed.computed_total_bob),
    )
  })
})

describe('buildTotalsDerivation — USA, garantía de participación', () => {
  it('se calcula sobre el remate, no sobre el FOB', () => {
    const { inputs, computed, derivation } = usaDerivation()
    const operands = step(derivation, 'guarantee').line.filter(
      (t): t is DerivationValueToken => t.kind === 'value',
    )

    expect(operands[0]?.source).toBe('auction')
    expect(operands[0]?.value).toBe(inputs.auction)
    expect(step(derivation, 'guarantee').result?.value).toBe(
      computed.computed_participation_guarantee,
    )
    expect(step(derivation, 'guarantee').note).toContain('REMATE')
  })

  it('nunca entra al total en dólares', () => {
    const { computed, derivation } = usaDerivation()
    const totalUsd = step(derivation, 'total_usd')
    expect(sourcesOf(addendTokens(totalUsd))).not.toContain(
      'computed_participation_guarantee',
    )
    expect(computed.computed_participation_guarantee).toBeGreaterThan(0)
  })

  it('sin remate da cero, pero la fila SIGUE estando y dice por qué', () => {
    const { computed, derivation } = usaDerivation({ auction: 0 })
    const guarantee = derivation.totals.find((t) => t.id === 'guarantee')

    expect(guarantee).toBeDefined()
    expect(computed.computed_participation_guarantee).toBe(0)
    expect(step(derivation, 'guarantee').note).toContain('no hay remate')
    expect(guarantee?.tone).toBe('warn')
  })
})

function addendTokens(s: DerivationStep): DerivationValueToken[] {
  return s.line.filter((t): t is DerivationValueToken => t.kind === 'value')
}

describe('buildTotalsDerivation — USA, casos de borde', () => {
  it('sin valor de tabla, la base cae al remate y lo dice', () => {
    const { inputs, computed, derivation } = usaDerivation({ fob_or_msrp: 0 })
    const base = addendTokens(step(derivation, 'fob_base'))

    expect(base[0]?.source).toBe('auction')
    expect(computed.breakdown.fob_base).toBeCloseTo(
      inputs.auction * inputs.gasoline_dp_factor,
      2,
    )
    expect(step(derivation, 'fob_base').note).toContain('remate')
  })

  it('sin valor de tabla ni remate todo da cero, sin NaN', () => {
    const { computed, derivation } = usaDerivation({
      fob_or_msrp: 0,
      auction: 0,
    })

    expect(computed.breakdown.fob_base).toBe(0)
    expect(step(derivation, 'fob_base').note).toContain('base es cero')
    for (const t of valueTokens(derivation)) {
      expect(Number.isFinite(t.value)).toBe(true)
      expect(t.formatted).not.toMatch(/NaN|Infinity/)
    }
  })

  it('con los tipos de cambio en cero no aparece ningún Infinity', () => {
    const { derivation } = usaDerivation({
      blue_dollar: 0,
      official_dollar: 0,
    })
    for (const t of valueTokens(derivation)) {
      expect(Number.isFinite(t.value)).toBe(true)
      expect(t.formatted).not.toMatch(/NaN|Infinity/)
    }
  })
})

describe('buildTotalsDerivation — USA, cuenta especial', () => {
  it('encendida mueve la comisión por giro y el total, no el CIF ni los impuestos', () => {
    const off = usaDerivation({ special_usa_account_enabled: false })
    const on = usaDerivation({
      special_usa_account_enabled: true,
      special_usa_account: 1000,
    })

    expect(on.computed.computed_transfer_usa).toBeGreaterThan(
      off.computed.computed_transfer_usa,
    )
    expect(on.computed.computed_total_usd).toBeGreaterThan(
      off.computed.computed_total_usd,
    )
    expect(on.computed.computed_cif).toBe(off.computed.computed_cif)
    expect(on.computed.computed_tax_total).toBe(off.computed.computed_tax_total)
    expect(on.computed.computed_policy).toBe(off.computed.computed_policy)
    expect(on.computed.computed_participation_guarantee).toBe(
      off.computed.computed_participation_guarantee,
    )
  })

  it('encendida aparece en el lado EE.UU. y la nota lo explica', () => {
    const on = usaDerivation({
      special_usa_account_enabled: true,
      special_usa_account: 1000,
    })
    const side = step(on.derivation, 'usa_side')

    expect(sourcesOf(addendTokens(side))).toContain('special_usa_account')
    expect(side.note).toContain('comisión por giro')
    expect(addends(side).reduce((a, b) => a + b, 0)).toBe(
      parseAmount(side.result?.formatted ?? ''),
    )
  })

  it('apagada no se muestra entre los sumandos', () => {
    const off = usaDerivation({ special_usa_account_enabled: false })
    const side = step(off.derivation, 'usa_side')
    expect(sourcesOf(addendTokens(side))).not.toContain('special_usa_account')
  })
})

describe('buildTotalsDerivation — China', () => {
  it('la transferencia sale de la compra MÁS los documentos de exportación', () => {
    const { inputs, computed, derivation } = chinaDerivation()
    const operands = addendTokens(step(derivation, 'transfer'))

    expect(sourcesOf(operands)).toEqual([
      'fob_or_msrp',
      'export_docs',
      'transfer_percent',
    ])
    expect(operands[0]?.value).toBe(inputs.fob_or_msrp)
    expect(operands[1]?.value).toBe(inputs.export_docs)
    expect(step(derivation, 'transfer').result?.value).toBe(computed.transfer)
    expect(step(derivation, 'transfer').note).toContain('MÁS')
  })

  it('el total en dólares se DIVIDE, no se suma', () => {
    const { computed, derivation } = chinaDerivation()
    const s = step(derivation, 'total_usd')

    expect(s.line.some((t) => t.kind === 'op' && t.text === '÷')).toBe(true)
    expect(s.line.some((t) => t.kind === 'op' && t.text === '+')).toBe(false)
    expect(s.result?.value).toBe(computed.total_usd)
    expect(computed.total_usd_blue).toBe(computed.total_usd)
  })

  it('el lado China incluye la compra', () => {
    const { inputs, computed, derivation } = chinaDerivation()
    const side = step(derivation, 'china_side')

    expect(sourcesOf(addendTokens(side))).toContain('fob_or_msrp')
    expect(chinaSideCosts(computed)).toBeCloseTo(
      computed.parallel_total + inputs.fob_or_msrp,
      2,
    )
    expect(addends(side).reduce((a, b) => a + b, 0)).toBe(
      parseAmount(side.result?.formatted ?? ''),
    )
  })

  it('ICE e IVA también salen del CIF más el GA', () => {
    const { computed, derivation } = chinaDerivation()
    for (const id of ['ice', 'iva']) {
      const operands = addendTokens(step(derivation, id))
      expect(operands[0]?.value).toBe(computed.poliza.computed_cif)
      expect(operands[1]?.value).toBe(computed.poliza.computed_tax_ga)
    }
  })

  it('no ofrece garantía de participación y lo dice', () => {
    const { derivation } = chinaDerivation()
    expect(derivation.totals.map((t) => t.id)).toEqual(['usd', 'bob'])
    expect(step(derivation, 'two_rates').note).toContain('garantía')
  })

  it('sólo `china_side_costs` puede ser un valor derivado', () => {
    const { derivation } = chinaDerivation()
    const derived = valueTokens(derivation).filter(
      (t) => t.origin === 'derived',
    )
    expect(new Set(sourcesOf(derived))).toEqual(new Set(['china_side_costs']))
  })

  it('las sumas cierran y ningún monto sale NaN', () => {
    const { derivation } = chinaDerivation({ fob_or_msrp: 27499.37 })
    for (const id of ['cif', 'poliza_usd', 'china_side']) {
      const s = step(derivation, id)
      expect(addends(s).reduce((a, b) => a + b, 0)).toBe(
        parseAmount(s.result?.formatted ?? ''),
      )
    }
    for (const t of valueTokens(derivation)) {
      expect(t.formatted).not.toMatch(/NaN|Infinity/)
    }
  })

  it('el total en dólares se rotula como paralelo, no como oficial', () => {
    const { derivation } = chinaDerivation()
    expect(derivation.totals.find((t) => t.id === 'usd')?.title).toContain(
      'paralelo',
    )
  })
})

describe('los operadores son sólo los cinco permitidos', () => {
  it.each([
    ['usa', usaDerivation().derivation],
    ['china', chinaDerivation().derivation],
  ])('%s', (_name, derivation) => {
    const ops = allSteps(derivation as QuoteTotalsDerivation)
      .flatMap((s) => s.line)
      .filter((t: DerivationToken) => t.kind === 'op')
      .map((t) => (t.kind === 'op' ? t.text : ''))
    for (const o of ops) {
      expect(['+', '×', '÷', '(', ')']).toContain(o)
    }
  })
})
