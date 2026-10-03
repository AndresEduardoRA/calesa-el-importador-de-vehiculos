import { describe, expect, it } from 'vitest'
import {
  boxSizeOptions,
  computeTotal,
  fromCents,
  resolveLine,
  suggestBox,
  suggestLogistics,
  toCents,
} from './quote-engine'
import type { QuoteSnapshot } from './quote-snapshot'

/**
 * Filas reales de las planillas, escritas como números (sin clientes). La tabla de
 * tramos es la de la planilla: 0–100 → 30, 101–300 → 40, … 5001–6000 → 600. El
 * límite inferior que se guarda es el SUPERIOR del tramo anterior (100, no 100,01):
 * el límite superior pertenece al tramo.
 */
const BRACKETS = [
  [0, 100, 30],
  [100, 300, 40],
  [300, 500, 70],
  [500, 700, 80],
  [700, 1000, 100],
  [1000, 2000, 200],
  [2000, 3000, 300],
  [3000, 4000, 400],
  [4000, 5000, 500],
  [5000, 6000, 600],
] as const

const PARACHOQUE = 'tipo-parachoque'
const FENDER = 'tipo-fender'
const SIN_CAJA = 'tipo-sin-caja'

function snapshot(
  overrides: {
    localRounding?: 'none' | 'integer'
    importFactor?: number
    localSurcharge?: number
  } = {},
): QuoteSnapshot {
  return {
    version: 1,
    currency: 'USD',
    settings: {
      id: 1,
      importFactor: overrides.importFactor ?? 1.15,
      localSurcharge: overrides.localSurcharge ?? 0.04,
      localRounding: overrides.localRounding ?? 'integer',
    },
    brackets: BRACKETS.map(([minCost, maxCost, amount]) => ({
      minCost,
      maxCost,
      amount,
    })),
    boxRates: [
      { partTypeId: PARACHOQUE, partTypeName: 'Parachoque', amount: 150 },
      { partTypeId: FENDER, partTypeName: 'Fender', amount: 100 },
    ],
    boxSizes: [20, 40, 50, 60, 100, 150, 200],
  }
}

const NO_OVERRIDE = { logisticsOverride: null, boxOverride: null } as const

describe('importado: costo × factor + logística + caja', () => {
  it('costo 600, logística 80, caja 150 (parachoque) → 920', () => {
    const line = resolveLine(snapshot(), {
      block: 'import',
      partTypeId: PARACHOQUE,
      cost: 600,
      ...NO_OVERRIDE,
    })
    expect(line.logisticsSuggested).toBe(80)
    expect(line.boxSuggested).toBe(150)
    expect(line.total).toBe(920)
    expect(line.missing).toEqual([])
  })

  it('costo 420, logística 70, caja 150 → 703', () => {
    const line = resolveLine(snapshot(), {
      block: 'import',
      partTypeId: PARACHOQUE,
      cost: 420,
      ...NO_OVERRIDE,
    })
    expect(line.logisticsUsed).toBe(70)
    expect(line.boxUsed).toBe(150)
    expect(line.total).toBe(703)
  })

  it('costo 25, logística 30, caja 20 (un tamaño estándar) → 78,75: los centavos se conservan', () => {
    const line = resolveLine(snapshot(), {
      block: 'import',
      partTypeId: SIN_CAJA,
      cost: 25,
      logisticsOverride: null,
      boxOverride: 20,
    })
    expect(line.logisticsUsed).toBe(30)
    expect(line.boxSuggested).toBeNull()
    expect(boxSizeOptions(snapshot())).toContain(20)
    expect(line.total).toBe(78.75)
  })

  it('con la logística pisada a mano: costo 240, usada 80 (sugerida 40), caja 100 → 456', () => {
    const line = resolveLine(snapshot(), {
      block: 'import',
      partTypeId: FENDER,
      cost: 240,
      logisticsOverride: 80,
      boxOverride: null,
    })
    expect(line.logisticsSuggested).toBe(40)
    expect(line.logisticsUsed).toBe(80)
    expect(line.logisticsModified).toBe(true)
    expect(line.boxSuggested).toBe(100)
    expect(line.boxModified).toBe(false)
    expect(line.total).toBe(456)
  })

  it('pisar con el mismo valor que sugiere la tabla no cuenta como modificado', () => {
    const line = resolveLine(snapshot(), {
      block: 'import',
      partTypeId: FENDER,
      cost: 240,
      logisticsOverride: 40,
      boxOverride: null,
    })
    expect(line.logisticsModified).toBe(false)
    expect(line.total).toBe(276 + 40 + 100)
  })

  it('el factor multiplica sólo el costo, no la logística ni la caja', () => {
    expect(
      computeTotal(snapshot({ importFactor: 2 }), {
        block: 'import',
        cost: 100,
        logistics: 30,
        box: 20,
      }),
    ).toBe(250)
  })
})

describe('local: (costo + logística + caja) × (1 + recargo), redondeado a entero', () => {
  it('costo 50, logística 30, caja 30, recargo 4 % → 114 (110 × 1,04 = 114,4)', () => {
    const line = resolveLine(snapshot(), {
      block: 'local',
      partTypeId: null,
      cost: 50,
      logisticsOverride: null,
      boxOverride: 30,
    })
    expect(line.logisticsUsed).toBe(30)
    expect(line.total).toBe(114)
  })

  it('costo 200, logística 40, caja 30, recargo 4 % → 281 (270 × 1,04 = 280,8)', () => {
    const line = resolveLine(snapshot(), {
      block: 'local',
      partTypeId: null,
      cost: 200,
      logisticsOverride: null,
      boxOverride: 30,
    })
    expect(line.logisticsUsed).toBe(40)
    expect(line.total).toBe(281)
  })

  it('el redondeo es configurable: sin redondeo quedan los centavos de la cuenta', () => {
    const none = snapshot({ localRounding: 'none' })
    const base = {
      block: 'local' as const,
      partTypeId: null,
      logisticsOverride: null,
    }
    expect(
      resolveLine(none, { ...base, cost: 50, boxOverride: 30 }).total,
    ).toBe(114.4)
    expect(
      resolveLine(none, { ...base, cost: 200, boxOverride: 30 }).total,
    ).toBe(280.8)
  })

  it('la mitad se redondea hacia arriba (110 × 1,05 = 115,5 → 116)', () => {
    expect(
      computeTotal(snapshot({ localSurcharge: 0.05 }), {
        block: 'local',
        cost: 50,
        logistics: 30,
        box: 30,
      }),
    ).toBe(116)
  })

  it('el redondeo no toca a los importados', () => {
    expect(
      computeTotal(snapshot({ localRounding: 'integer' }), {
        block: 'import',
        cost: 25,
        logistics: 30,
        box: 20,
      }),
    ).toBe(78.75)
  })
})

describe('los bordes de los tramos', () => {
  const s = snapshot()

  it('el límite superior es del tramo: 100 → 30 y 100,01 → 40', () => {
    expect(suggestLogistics(s, 100)).toBe(30)
    expect(suggestLogistics(s, 100.01)).toBe(40)
  })

  it('cada límite de la planilla cae en su tramo', () => {
    for (const [, max, amount] of BRACKETS) {
      expect(suggestLogistics(s, max), `hasta ${max}`).toBe(amount)
    }
    expect(suggestLogistics(s, 0.01)).toBe(30)
    expect(suggestLogistics(s, 6000)).toBe(600)
  })

  it('por encima del último tramo no hay valor sugerido: la logística queda vacía y se pide', () => {
    expect(suggestLogistics(s, 6000.01)).toBeNull()
    const line = resolveLine(s, {
      block: 'import',
      partTypeId: PARACHOQUE,
      cost: 7500,
      ...NO_OVERRIDE,
    })
    expect(line.logisticsSuggested).toBeNull()
    expect(line.logisticsUsed).toBeNull()
    expect(line.missing).toEqual(['logistics'])
    expect(line.total).toBeNull()

    // Con el monto escrito a mano, se calcula.
    const filled = resolveLine(s, {
      block: 'import',
      partTypeId: PARACHOQUE,
      cost: 7500,
      logisticsOverride: 650,
      boxOverride: null,
    })
    expect(filled.missing).toEqual([])
    expect(filled.logisticsModified).toBe(true)
    expect(filled.total).toBe(7500 * 1.15 + 650 + 150)
  })

  it('el tramo más bajo incluye su límite inferior: un costo 0 paga el primer tramo', () => {
    expect(suggestLogistics(s, 0)).toBe(30)
  })

  it('sólo el tramo más bajo incluye su límite inferior: el 100 sigue siendo del primero, no del segundo', () => {
    expect(suggestLogistics(s, 100)).toBe(30)
    expect(suggestLogistics(s, 300)).toBe(40)
  })

  it('un costo negativo o que no es un número sigue sin tramo: se pide el monto', () => {
    expect(suggestLogistics(s, -0.01)).toBeNull()
    expect(suggestLogistics(s, -5)).toBeNull()
    expect(suggestLogistics(s, Number.NaN)).toBeNull()
  })

  it('un costo 0 por debajo del límite inferior de un primer tramo que no arranca en 0 no tiene tramo', () => {
    const shifted = {
      ...s,
      brackets: [{ minCost: 50, maxCost: 100, amount: 30 }],
    }
    expect(suggestLogistics(shifted, 0)).toBeNull()
    expect(suggestLogistics(shifted, 50)).toBe(30)
    expect(suggestLogistics(shifted, 49.99)).toBeNull()
  })

  it('un costo 0 («Prov. Cliente») paga logística y caja: costo 0, logística 30, caja 20 → 50', () => {
    const line = resolveLine(s, {
      block: 'import',
      partTypeId: PARACHOQUE,
      cost: 0,
      logisticsOverride: null,
      boxOverride: 20,
    })
    expect(line.logisticsSuggested).toBe(30)
    expect(line.logisticsModified).toBe(false)
    expect(line.missing).toEqual([])
    expect(line.total).toBe(50)
  })

  it('sin tramos cargados nunca hay sugerencia', () => {
    expect(suggestLogistics({ ...s, brackets: [] }, 100)).toBeNull()
  })
})

describe('la caja', () => {
  const s = snapshot()

  it('sale del monto del tipo si lo tiene', () => {
    expect(suggestBox(s, PARACHOQUE)).toBe(150)
    expect(suggestBox(s, FENDER)).toBe(100)
  })

  it('un tipo sin monto, o sin tipo, no tiene sugerencia: se elige un tamaño o se escribe', () => {
    expect(suggestBox(s, SIN_CAJA)).toBeNull()
    expect(suggestBox(s, null)).toBeNull()
    const line = resolveLine(s, {
      block: 'import',
      partTypeId: SIN_CAJA,
      cost: 25,
      ...NO_OVERRIDE,
    })
    expect(line.missing).toEqual(['box'])
    expect(line.total).toBeNull()
  })

  it('falta la logística y la caja a la vez: las dos se piden', () => {
    const line = resolveLine(s, {
      block: 'local',
      partTypeId: null,
      cost: 9000,
      ...NO_OVERRIDE,
    })
    expect(line.missing).toEqual(['logistics', 'box'])
  })

  it('los tamaños estándar son los de la lista, de menor a mayor', () => {
    expect(boxSizeOptions(s)).toEqual([20, 40, 50, 60, 100, 150, 200])
  })
})

describe('la cuenta en centavos enteros', () => {
  it('ida y vuelta sin ruido de coma flotante', () => {
    expect(toCents(28.75)).toBe(2875)
    expect(toCents(0.29)).toBe(29)
    expect(toCents(1.005 * 100)).toBe(10050)
    expect(fromCents(7875)).toBe(78.75)
  })

  it('un total que cae justo en la mitad de un centavo se redondea hacia arriba', () => {
    // 10,10 × 1,15 = 11,615 → 11,62 (en coma flotante daría 11,61).
    expect(
      computeTotal(snapshot(), {
        block: 'import',
        cost: 10.1,
        logistics: 0,
        box: 0,
      }),
    ).toBe(11.62)
  })

  it('un costo que no es un número no se calcula', () => {
    expect(
      computeTotal(snapshot(), {
        block: 'import',
        cost: Number.NaN,
        logistics: 30,
        box: 20,
      }),
    ).toBeNull()
  })
})
