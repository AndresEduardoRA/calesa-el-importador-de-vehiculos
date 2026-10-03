import { describe, expect, it } from 'vitest'
import { resolveLine } from './quote-engine'
import { parseQuoteSnapshot } from './quote-snapshot'

/** Lo que arma `create_part_quote`: snake_case, `numeric` a veces como texto. */
function raw() {
  return {
    version: 1,
    currency: 'USD',
    settings: {
      id: 3,
      import_factor: 1.15,
      local_surcharge: '0.0400',
      local_rounding: 'integer',
    },
    brackets: [
      { min_cost: 100, max_cost: 300, amount: 40 },
      { min_cost: 0, max_cost: 100, amount: '30.00' },
    ],
    box_rates: [
      { part_type_id: 'tipo-a', part_type_name: 'Parachoque', amount: 150 },
    ],
    box_sizes: [{ amount: 60 }, { amount: 20 }],
  }
}

describe('parseQuoteSnapshot', () => {
  it('lee lo que guarda la base y ordena tramos y tamaños', () => {
    const s = parseQuoteSnapshot(raw())
    expect(s.settings).toEqual({
      id: 3,
      importFactor: 1.15,
      localSurcharge: 0.04,
      localRounding: 'integer',
    })
    expect(s.brackets.map((b) => b.minCost)).toEqual([0, 100])
    expect(s.brackets[0]?.amount).toBe(30)
    expect(s.boxSizes).toEqual([20, 60])
    expect(s.boxRates).toEqual([
      { partTypeId: 'tipo-a', partTypeName: 'Parachoque', amount: 150 },
    ])
  })

  it('el motor calcula sobre la foto leída', () => {
    const s = parseQuoteSnapshot(raw())
    expect(
      resolveLine(s, {
        block: 'local',
        partTypeId: null,
        cost: 50,
        logisticsOverride: null,
        boxOverride: 30,
      }).total,
    ).toBe(114)
  })

  it('un costo 0 cae en el tramo más bajo de la foto (el «0 – 100» incluye el 0), venga como venga ordenada', () => {
    const s = parseQuoteSnapshot(raw()) // los tramos de raw() llegan desordenados
    const zero = resolveLine(s, {
      block: 'import',
      partTypeId: 'tipo-a',
      cost: 0,
      logisticsOverride: null,
      boxOverride: null,
    })
    expect(zero.logisticsSuggested).toBe(30)
    expect(zero.total).toBe(30 + 150)
    // Sólo el más bajo incluye su límite inferior: el 100 sigue siendo del primero.
    expect(
      resolveLine(s, {
        block: 'import',
        partTypeId: 'tipo-a',
        cost: 100,
        logisticsOverride: null,
        boxOverride: null,
      }).logisticsSuggested,
    ).toBe(30)
  })

  it('cambiar el objeto de configuración de donde salió no altera la foto ya leída', () => {
    const source = raw()
    const s = parseQuoteSnapshot(source)
    const before = resolveLine(s, {
      block: 'import',
      partTypeId: 'tipo-a',
      cost: 25,
      logisticsOverride: null,
      boxOverride: null,
    }).total

    source.settings.import_factor = 9
    source.brackets.length = 0
    source.box_rates.length = 0

    expect(
      resolveLine(s, {
        block: 'import',
        partTypeId: 'tipo-a',
        cost: 25,
        logisticsOverride: null,
        boxOverride: null,
      }).total,
    ).toBe(before)
    expect(before).toBe(25 * 1.15 + 30 + 150)
  })

  it('rechaza una forma que no es la de la base, diciendo qué campo', () => {
    const bad = (mutate: (r: ReturnType<typeof raw>) => unknown) => () =>
      parseQuoteSnapshot(mutate(raw()))
    expect(bad(() => null)).toThrow(/raíz/)
    expect(bad((r) => ({ ...r, version: 2 }))).toThrow(/versión/)
    expect(bad((r) => ({ ...r, currency: 'EUR' }))).toThrow(/moneda/)
    expect(
      bad((r) => ({ ...r, settings: { ...r.settings, local_rounding: 'x' } })),
    ).toThrow(/local_rounding/)
    expect(
      bad((r) => ({ ...r, settings: { ...r.settings, import_factor: 0 } })),
    ).toThrow(/import_factor/)
    expect(bad((r) => ({ ...r, brackets: 'no' }))).toThrow(/brackets/)
    expect(bad((r) => ({ ...r, box_sizes: [{ amount: 'x' }] }))).toThrow(
      /tamaño/,
    )
  })
})
