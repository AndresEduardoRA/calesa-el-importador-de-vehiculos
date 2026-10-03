import { describe, expect, it } from 'vitest'

import {
  describeBracket,
  formatFactor,
  formatSurcharge,
  isQuoteConfigured,
  suggestedMinCost,
  validateBoxRate,
  validateBoxSize,
  validateBracket,
  validateQuoteSettings,
  type LogisticsBracket,
} from './part-quote-config'

function bracket(
  over: Partial<LogisticsBracket> &
    Pick<LogisticsBracket, 'minCost' | 'maxCost'>,
): LogisticsBracket {
  return {
    id: `${over.minCost}-${over.maxCost}`,
    amount: 30,
    currency: 'USD',
    isActive: true,
    ...over,
  }
}

describe('isQuoteConfigured', () => {
  it('sin ninguna versión de la configuración no hay cotizador', () => {
    expect(isQuoteConfigured({ current: null })).toBe(false)
  })

  it('con una versión sí, aunque no haya tramos ni cajas', () => {
    expect(
      isQuoteConfigured({
        current: {
          id: 1,
          importFactor: 1.15,
          localSurcharge: 0.04,
          localRounding: 'integer',
          createdAt: '2026-10-03T00:00:00Z',
          createdByName: null,
        },
      }),
    ).toBe(true)
  })
})

describe('suggestedMinCost: el siguiente tramo empieza donde terminó el anterior', () => {
  const rows = [
    bracket({ minCost: 0, maxCost: 100 }),
    bracket({ minCost: 100, maxCost: 200 }),
    bracket({ minCost: 200, maxCost: 300, isActive: false }),
    bracket({ minCost: 0, maxCost: 700, currency: 'BOB' }),
  ]

  it('toma el límite superior más alto de los ACTIVOS de esa moneda', () => {
    expect(suggestedMinCost(rows, 'USD')).toBe(200)
    expect(suggestedMinCost(rows, 'BOB')).toBe(700)
  })

  it('sin tramos empieza en 0', () => {
    expect(suggestedMinCost([], 'USD')).toBe(0)
  })
})

describe('describeBracket: el límite superior es del tramo', () => {
  it('«Más de 100 hasta 200»', () => {
    expect(describeBracket({ minCost: 100, maxCost: 200 })).toBe(
      'Más de 100 hasta 200',
    )
  })

  it('el tramo más bajo incluye su límite inferior: «Desde 0 hasta 100»', () => {
    expect(
      describeBracket({ minCost: 0, maxCost: 100 }, { lowest: true }),
    ).toBe('Desde 0 hasta 100')
  })

  it('decimales con coma, sin ceros de más', () => {
    expect(describeBracket({ minCost: 100.5, maxCost: 200 })).toBe(
      'Más de 100,5 hasta 200',
    )
  })
})

describe('validateBracket: los CHECK de la tabla, antes de ir a la base', () => {
  const ok = {
    minCost: 0,
    maxCost: 100,
    amount: 30,
    currency: 'USD' as const,
    isActive: true,
  }

  it('un tramo del Excel es válido', () => {
    expect(validateBracket(ok)).toBeNull()
    expect(
      validateBracket({ ...ok, minCost: 5000, maxCost: 6000, amount: 600 }),
    ).toBeNull()
  })

  it('un rango vacío o al revés se rechaza', () => {
    expect(validateBracket({ ...ok, minCost: 100, maxCost: 100 })).toMatch(
      /mayor que el inferior/,
    )
    expect(validateBracket({ ...ok, minCost: 100, maxCost: 50 })).toMatch(
      /mayor que el inferior/,
    )
  })

  it('negativos y no numéricos se rechazan', () => {
    expect(validateBracket({ ...ok, minCost: -1 })).toMatch(/negativo/)
    expect(validateBracket({ ...ok, amount: -5 })).toMatch(/negativo/)
    expect(validateBracket({ ...ok, maxCost: Number.NaN })).toMatch(/números/)
  })

  it('una moneda que no es USD ni BOB se rechaza', () => {
    expect(
      validateBracket({ ...ok, currency: 'EUR' as unknown as 'USD' }),
    ).toMatch(/USD o BOB/)
  })
})

describe('validateBoxRate', () => {
  it('pide el tipo, un monto >= 0 y una moneda válida', () => {
    expect(
      validateBoxRate({ partTypeId: 't', amount: 12, currency: 'USD' }),
    ).toBeNull()
    expect(
      validateBoxRate({ partTypeId: '', amount: 12, currency: 'USD' }),
    ).toMatch(/tipo/)
    expect(
      validateBoxRate({ partTypeId: 't', amount: -1, currency: 'USD' }),
    ).toMatch(/negativo/)
  })
})

describe('validateQuoteSettings', () => {
  it('el factor es > 0 y el recargo >= 0', () => {
    expect(
      validateQuoteSettings({
        importFactor: 1.15,
        localSurcharge: 0.04,
        localRounding: 'integer',
      }),
    ).toBeNull()
    expect(
      validateQuoteSettings({
        importFactor: 1,
        localSurcharge: 0,
        localRounding: 'none',
      }),
    ).toBeNull()
    expect(
      validateQuoteSettings({
        importFactor: 0,
        localSurcharge: 0.04,
        localRounding: 'none',
      }),
    ).toMatch(/mayor que 0/)
    expect(
      validateQuoteSettings({
        importFactor: 1.15,
        localSurcharge: -0.01,
        localRounding: 'none',
      }),
    ).toMatch(/negativo/)
    expect(
      validateQuoteSettings({
        importFactor: 1.15,
        localSurcharge: 0.04,
        // @ts-expect-error — un redondeo que la base no admite
        localRounding: 'ceil',
      }),
    ).toMatch(/redondeo/)
  })
})

describe('validateBoxSize', () => {
  it('un tamaño es un número no negativo con moneda USD o BOB', () => {
    expect(
      validateBoxSize({ amount: 20, currency: 'USD', isActive: true }),
    ).toBeNull()
    expect(
      validateBoxSize({ amount: 0, currency: 'BOB', isActive: false }),
    ).toBeNull()
    expect(
      validateBoxSize({ amount: -1, currency: 'USD', isActive: true }),
    ).toMatch(/negativo/)
    expect(
      validateBoxSize({ amount: Number.NaN, currency: 'USD', isActive: true }),
    ).toMatch(/número/)
  })
})

describe('formato', () => {
  it('el factor y el recargo como se dicen en el Excel', () => {
    expect(formatFactor(1.15)).toBe('×1,15')
    expect(formatSurcharge(0.04)).toBe('4 %')
    expect(formatSurcharge(0.045)).toBe('4,5 %')
  })
})
