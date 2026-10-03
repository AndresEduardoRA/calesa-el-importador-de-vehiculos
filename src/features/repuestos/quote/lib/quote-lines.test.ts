import { describe, expect, it } from 'vitest'
import {
  describeMissing,
  overrideOf,
  resolveForSave,
  summarizeBlock,
  validateLineInputs,
  viewLine,
  type DraftLine,
  type LineSaveInput,
} from './quote-lines'
import {
  TIPO_FARO,
  TIPO_FENDER,
  TIPO_PARACHOQUE,
  planillaSnapshot,
} from './quote-fixtures'

function draft(over: Partial<DraftLine>): DraftLine {
  return {
    key: 'k',
    id: null,
    block: 'import',
    description: 'Parachoque',
    partTypeId: TIPO_PARACHOQUE,
    cost: 600,
    logisticsOverride: null,
    boxOverride: null,
    ...over,
  }
}

describe('viewLine: las columnas de la planilla', () => {
  const s = planillaSnapshot()

  it('importado: 600 parachoque → costo × factor 690, logística 80, caja 150, total 920', () => {
    const v = viewLine(s, draft({}))
    expect(v.costWithFactor).toBe(690)
    expect(v.logisticsUsed).toBe(80)
    expect(v.boxUsed).toBe(150)
    expect(v.total).toBe(920)
    expect(v.subtotal).toBeNull()
    expect(v.logisticsModified).toBe(false)
  })

  it('importado: 240 fender con la logística pisada a 80 → 456, modificado', () => {
    const v = viewLine(
      s,
      draft({
        description: 'Fender',
        partTypeId: TIPO_FENDER,
        cost: 240,
        logisticsOverride: 80,
      }),
    )
    expect(v.logisticsSuggested).toBe(40)
    expect(v.logisticsModified).toBe(true)
    expect(v.total).toBe(456)
  })

  it('local: 200 + 40 + 30 → total 270 y total + recargo 281', () => {
    const v = viewLine(
      s,
      draft({
        block: 'local',
        description: 'Retrovisor',
        partTypeId: null,
        cost: 200,
        boxOverride: 30,
      }),
    )
    expect(v.subtotal).toBe(270)
    expect(v.total).toBe(281)
  })

  it('una fila recién agregada, sin costo, no calcula nada ni inventa una falta de logística', () => {
    const v = viewLine(s, draft({ cost: null }))
    expect(v.missingCost).toBe(true)
    expect(v.total).toBeNull()
    expect(v.costWithFactor).toBeNull()
    expect(describeMissing(v)).toBe('el costo')
  })

  it('un costo 0 («Prov. Cliente») paga logística y caja', () => {
    const v = viewLine(s, draft({ cost: 0 }))
    expect(v.logisticsSuggested).toBe(30)
    expect(v.costWithFactor).toBe(0)
    expect(v.total).toBe(180)
  })

  it('por encima del último tramo la logística queda vacía y se pide el monto', () => {
    const v = viewLine(s, draft({ cost: 7000 }))
    expect(v.logisticsUsed).toBeNull()
    expect(v.total).toBeNull()
    expect(describeMissing(v)).toBe('la logística')
  })

  it('un tipo sin caja pide la caja; sin tipo ni logística, las dos', () => {
    expect(describeMissing(viewLine(s, draft({ partTypeId: TIPO_FARO })))).toBe(
      'la caja',
    )
    expect(
      describeMissing(viewLine(s, draft({ partTypeId: null, cost: 9000 }))),
    ).toBe('la logística y la caja')
    expect(describeMissing(viewLine(s, draft({})))).toBeNull()
  })
})

describe('summarizeBlock', () => {
  const s = planillaSnapshot()

  it('suma los totales del bloque (920 + 456 = 1376) y cuenta las que no tienen total', () => {
    const views = [
      viewLine(s, draft({})),
      viewLine(
        s,
        draft({
          partTypeId: TIPO_FENDER,
          cost: 240,
          logisticsOverride: 80,
        }),
      ),
      viewLine(s, draft({ cost: null })),
    ]
    const sum = summarizeBlock(views)
    expect(sum.total).toBe(1376)
    expect(sum.incomplete).toBe(1)
    expect(sum.lines).toBe(3)
  })

  it('un local suma las dos columnas: total 270 y total + recargo 281', () => {
    const sum = summarizeBlock([
      viewLine(
        s,
        draft({ block: 'local', partTypeId: null, cost: 200, boxOverride: 30 }),
      ),
    ])
    expect(sum.subtotal).toBe(270)
    expect(sum.total).toBe(281)
  })

  it('un bloque vacío suma 0', () => {
    expect(summarizeBlock([])).toEqual({
      lines: 0,
      total: 0,
      subtotal: 0,
      incomplete: 0,
    })
  })

  it('suma en centavos enteros: sin ruido de coma flotante', () => {
    const cheap = planillaSnapshot()
    const views = [10.1, 10.2].map((cost) =>
      viewLine(cheap, draft({ cost, partTypeId: TIPO_FENDER })),
    )
    // 10,1 × 1,15 = 11,615 → 11,62 ; 10,2 × 1,15 = 11,73  (+30 +100 cada una)
    expect(summarizeBlock(views).total).toBe(141.62 + 141.73)
  })
})

function input(over: Partial<LineSaveInput> = {}): LineSaveInput {
  return {
    id: null,
    block: 'import',
    description: 'Parachoque',
    partTypeId: TIPO_PARACHOQUE,
    cost: 600,
    logisticsOverride: null,
    boxOverride: null,
    ...over,
  }
}

describe('validateLineInputs', () => {
  it('acepta líneas bien formadas', () => {
    expect(validateLineInputs([input(), input({ cost: 0 })])).toBeNull()
  })

  it('una fila sin costo no se guarda y dice cuál', () => {
    expect(validateLineInputs([input({ cost: null })])).toMatch(
      /Falta el costo de «Parachoque»/,
    )
  })

  it('descripción vacía, demasiado larga, bloque o ids inválidos', () => {
    expect(validateLineInputs([input({ description: '   ' })])).toMatch(
      /línea 1 no tiene descripción/,
    )
    expect(
      validateLineInputs([input({ description: 'x'.repeat(301) })]),
    ).toMatch(/300 caracteres/)
    expect(validateLineInputs([input({ block: 'otro' as 'import' })])).toMatch(
      /bloque/,
    )
    expect(validateLineInputs([input({ id: 'no-uuid' })])).toMatch(
      /no es válida/,
    )
    expect(validateLineInputs([input({ partTypeId: 'no-uuid' })])).toMatch(
      /tipo de pieza/,
    )
  })

  it('montos negativos, infinitos o enormes', () => {
    expect(validateLineInputs([input({ cost: -1 })])).toMatch(/Costo/)
    expect(validateLineInputs([input({ logisticsOverride: -5 })])).toMatch(
      /Logística/,
    )
    expect(validateLineInputs([input({ boxOverride: Infinity })])).toMatch(
      /Caja/,
    )
    expect(validateLineInputs([input({ cost: 1e12 })])).toMatch(/Costo/)
  })
})

describe('resolveForSave y overrideOf: lo que se guarda y cómo se reabre', () => {
  const s = planillaSnapshot()

  it('guarda lo sugerido, lo usado y el total del motor', () => {
    expect(
      resolveForSave(
        s,
        input({ partTypeId: TIPO_FENDER, cost: 240, logisticsOverride: 80 }),
      ),
    ).toEqual({
      cost: 240,
      logistics_suggested: 40,
      logistics_used: 80,
      box_suggested: 100,
      box_used: 100,
      total: 456,
    })
  })

  it('una línea incompleta guarda total null', () => {
    expect(resolveForSave(s, input({ cost: 7000 })).total).toBeNull()
  })

  it('al reabrir, el usado distinto del sugerido es lo pisado; igual, nada', () => {
    expect(overrideOf(80, 40)).toBe(80)
    expect(overrideOf(40, 40)).toBeNull()
    expect(overrideOf(650, null)).toBe(650)
    expect(overrideOf(null, null)).toBeNull()
  })
})
