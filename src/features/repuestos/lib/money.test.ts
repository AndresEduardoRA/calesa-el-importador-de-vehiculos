import { describe, expect, it } from 'vitest'
import {
  CURRENCY_OPTIONS,
  DEFAULT_CURRENCY,
  PART_CURRENCIES,
  approxTotalUsd,
  currenciesOf,
  describeRate,
  formatAmount,
  formatTotals,
  isPartCurrency,
  isUsableRate,
  marginByCurrency,
  sortMarginRows,
  sumByCurrency,
} from './money'

describe('las monedas', () => {
  it('son USD y BOB, USD por defecto y primero', () => {
    expect(PART_CURRENCIES).toEqual(['USD', 'BOB'])
    expect(DEFAULT_CURRENCY).toBe('USD')
    expect(CURRENCY_OPTIONS).toEqual([
      { value: 'USD', label: 'USD' },
      { value: 'BOB', label: 'BOB' },
    ])
  })

  it('isPartCurrency no acepta otra cosa', () => {
    expect(isPartCurrency('USD')).toBe(true)
    expect(isPartCurrency('BOB')).toBe(true)
    for (const bad of ['EUR', 'usd', '', null, undefined, 5]) {
      expect(isPartCurrency(bad), String(bad)).toBe(false)
    }
  })
})

describe('formatAmount', () => {
  it('pega la moneda y usa dos decimales', () => {
    expect(formatAmount(1234.5, 'USD')).toMatch(/^USD 1.234,50$/)
    expect(formatAmount(0, 'BOB')).toBe('BOB 0,00')
  })
})

describe('sumByCurrency: una suma POR moneda, nunca mezcladas', () => {
  it('separa USD de BOB', () => {
    expect(
      sumByCurrency([
        { amount: 60, currency: 'USD' },
        { amount: 300, currency: 'BOB' },
        { amount: 40, currency: 'USD' },
      ]),
    ).toEqual({ USD: 100, BOB: 300 })
  })

  it('un monto sin cargar no suma ni cuenta como cero: la moneda sin montos no figura', () => {
    expect(
      sumByCurrency([
        { amount: null, currency: 'USD' },
        { amount: 5, currency: 'BOB' },
      ]),
    ).toEqual({ BOB: 5 })
    expect(sumByCurrency([])).toEqual({})
  })

  it('no arrastra el ruido del punto flotante (0,1 + 0,2)', () => {
    expect(
      sumByCurrency([
        { amount: 0.1, currency: 'USD' },
        { amount: 0.2, currency: 'USD' },
      ]),
    ).toEqual({ USD: 0.3 })
  })

  it('currenciesOf y formatTotals respetan el orden USD → BOB', () => {
    const totals = { BOB: 50, USD: 100 }
    expect(currenciesOf(totals)).toEqual(['USD', 'BOB'])
    expect(formatTotals(totals)).toBe(
      `${formatAmount(100, 'USD')} · ${formatAmount(50, 'BOB')}`,
    )
    expect(formatTotals({})).toBeNull()
  })
})

describe('marginByCurrency: precios USD menos compras USD, precios BOB menos compras BOB', () => {
  it('un margen por moneda', () => {
    expect(
      marginByCurrency(
        { USD: 100, BOB: 700 },
        { USD: 60, BOB: 300 },
        { USD: 50 },
      ),
    ).toEqual([
      { currency: 'USD', sales: 100, purchases: 60, payments: 50, margin: 40 },
      { currency: 'BOB', sales: 700, purchases: 300, payments: 0, margin: 400 },
    ])
  })

  it('NUNCA resta monedas distintas: compras en una sola moneda no tocan el margen de la otra', () => {
    const rows = marginByCurrency({ USD: 100 }, { BOB: 300 })
    expect(rows).toEqual([
      { currency: 'USD', sales: 100, purchases: 0, payments: 0, margin: 100 },
      { currency: 'BOB', sales: 0, purchases: 300, payments: 0, margin: -300 },
    ])
  })

  it('una moneda sin ningún movimiento no tiene fila, y un margen negativo es un número', () => {
    expect(marginByCurrency({}, {})).toEqual([])
    expect(marginByCurrency({ USD: 10 }, { USD: 25.5 })[0]?.margin).toBe(-15.5)
  })

  it('sortMarginRows ordena USD → BOB', () => {
    const rows = [
      { currency: 'BOB', sales: 1, purchases: 0, payments: 0, margin: 1 },
      { currency: 'USD', sales: 2, purchases: 0, payments: 0, margin: 2 },
    ] as const
    expect(sortMarginRows(rows).map((r) => r.currency)).toEqual(['USD', 'BOB'])
  })
})

describe('el total convertido: aparte, aproximado y con la tasa', () => {
  it('sin tasa configurada (o inservible) no se convierte nada: no se inventa una', () => {
    expect(approxTotalUsd({ USD: 10, BOB: 70 }, null)).toBeNull()
    expect(approxTotalUsd({ USD: 10, BOB: 70 }, undefined)).toBeNull()
    expect(approxTotalUsd({ USD: 10, BOB: 70 }, 0)).toBeNull()
    expect(approxTotalUsd({ USD: 10, BOB: 70 }, Number.NaN)).toBeNull()
    expect(isUsableRate(-1)).toBe(false)
    expect(isUsableRate(6.96)).toBe(true)
  })

  it('con una sola moneda no hay nada que convertir', () => {
    expect(approxTotalUsd({ USD: 10 }, 6.96)).toBeNull()
    expect(approxTotalUsd({ BOB: 70 }, 6.96)).toBeNull()
    expect(approxTotalUsd({}, 6.96)).toBeNull()
  })

  it('con las dos: USD + BOB / tasa, a centavos', () => {
    expect(approxTotalUsd({ USD: 10, BOB: 696 }, 6.96)).toBe(110)
    expect(approxTotalUsd({ USD: 0, BOB: 100 }, 7)).toBe(14.29)
    // Un margen negativo en bolivianos resta.
    expect(approxTotalUsd({ USD: 100, BOB: -696 }, 6.96)).toBe(0)
  })

  it('el texto dice que es aproximado y con qué tasa', () => {
    const text = describeRate({
      rate: 6.96,
      label: 'Paralelo',
      updatedAt: null,
    })
    expect(text).toContain('aprox.')
    expect(text).toContain('6,96')
    expect(text).toContain('Paralelo')
  })
})
