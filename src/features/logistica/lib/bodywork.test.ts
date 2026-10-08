import { describe, expect, it } from 'vitest'
import {
  bodyworkBudgetState,
  bodyworkConversionNotice,
  bodyworkPaidLine,
  bodyworkUnconvertedNotice,
  fmtBobPerUsd,
  fmtPaidPct,
  plataBodyworkHint,
  type BodyworkAmounts,
  type VehicleBodyworkStatus,
} from './bodywork'

/** `Intl` separa «Bs» del número con un espacio duro; los textos se comparan con espacio común. */
function plain(s: string | null): string | null {
  return s?.replace(/\u00a0/g, ' ') ?? null
}

function amounts(over: Partial<BodyworkAmounts> = {}): BodyworkAmounts {
  return {
    paid: 300,
    paidPct: 30,
    bobPerUsd: 12,
    convertedCount: 0,
    convertedSource: 0,
    unconvertedCount: 0,
    unconvertedSource: 0,
    ...over,
  }
}

function status(
  over: Partial<VehicleBodyworkStatus> = {},
): VehicleBodyworkStatus {
  return {
    vehicleId: 'v1',
    hasRow: true,
    budgetAmount: 1000,
    budgetCurrency: 'USD',
    shop: null,
    notes: null,
    updatedAt: '2026-10-08T12:00:00Z',
    workshopArrivedAt: null,
    amounts: amounts(),
    meetsThreshold: null,
    ...over,
  }
}

describe('bodyworkBudgetState', () => {
  it('sin fila o presupuesto NULL: sin presupuesto; 0: sin chapería; > 0: presupuesto', () => {
    expect(bodyworkBudgetState(null)).toBe('sin-presupuesto')
    expect(bodyworkBudgetState(status({ budgetAmount: null }))).toBe(
      'sin-presupuesto',
    )
    expect(bodyworkBudgetState(status({ budgetAmount: 0 }))).toBe(
      'sin-chaperia',
    )
    expect(bodyworkBudgetState(status({ budgetAmount: 1 }))).toBe('presupuesto')
  })
})

describe('fmtPaidPct', () => {
  it('redondea hacia abajo: 49,99 no se muestra como 50', () => {
    expect(fmtPaidPct(49.99)).toBe('49 %')
    expect(fmtPaidPct(30)).toBe('30 %')
    expect(fmtPaidPct(0)).toBe('0 %')
    expect(fmtPaidPct(120)).toBe('120 %')
  })

  it('un pago chiquito no se pierde', () => {
    expect(fmtPaidPct(0.4)).toBe('menos de 1 %')
  })
})

describe('los avisos de la conversión', () => {
  it('dice cuánto se convirtió y a qué tasa (dólar paralelo)', () => {
    expect(fmtBobPerUsd(12)).toBe('Bs 12,00 por USD (dólar paralelo)')
    expect(
      plain(
        bodyworkConversionNotice(
          amounts({ convertedCount: 1, convertedSource: 1200 }),
          'USD',
        ),
      ),
    ).toBe('Incluye Bs 1.200 convertidos a Bs 12,00 por USD (dólar paralelo).')
    // Presupuesto en BOB: lo convertido estaba en USD.
    expect(
      plain(
        bodyworkConversionNotice(
          amounts({ convertedCount: 1, convertedSource: 100 }),
          'BOB',
        ),
      ),
    ).toBe('Incluye $100 convertidos a Bs 12,00 por USD (dólar paralelo).')
    expect(bodyworkConversionNotice(amounts(), 'USD')).toBeNull()
  })

  it('dice cuántos pagos no cuentan por falta de tasa, en singular y en plural', () => {
    expect(
      plain(
        bodyworkUnconvertedNotice(
          amounts({
            bobPerUsd: null,
            unconvertedCount: 1,
            unconvertedSource: 1200,
          }),
          'USD',
        ),
      ),
    ).toBe(
      '1 pago de chapería (Bs 1.200) no cuenta: no hay dólar paralelo cargado para convertirlo a USD.',
    )
    expect(
      bodyworkUnconvertedNotice(
        amounts({
          bobPerUsd: null,
          unconvertedCount: 2,
          unconvertedSource: 150,
        }),
        'BOB',
      ),
    ).toBe(
      '2 pagos de chapería ($150) no cuentan: no hay dólar paralelo cargado para convertirlos a BOB.',
    )
    expect(bodyworkUnconvertedNotice(amounts(), 'USD')).toBeNull()
  })
})

describe('plataBodyworkHint (carátula de Plata)', () => {
  it('«Chapería 30 %» con presupuesto y a quien lee los pagos, sin «de umbral»', () => {
    expect(plataBodyworkHint(status())).toBe('Chapería 30 %')
  })

  it('nada sin presupuesto, con presupuesto 0, sin montos o sin fila', () => {
    expect(plataBodyworkHint(null)).toBeNull()
    expect(plataBodyworkHint(status({ budgetAmount: null }))).toBeNull()
    expect(
      plataBodyworkHint(
        status({ budgetAmount: 0, amounts: amounts({ paidPct: null }) }),
      ),
    ).toBeNull()
    expect(plataBodyworkHint(status({ amounts: null }))).toBeNull()
  })
})

describe('bodyworkPaidLine (cabecera de Pagos)', () => {
  it('«Chapería: pagado X de Y» en la moneda del presupuesto', () => {
    expect(bodyworkPaidLine(status())).toBe('Chapería: pagado $300 de $1,000')
    expect(
      plain(
        bodyworkPaidLine(
          status({
            budgetCurrency: 'BOB',
            budgetAmount: 12000,
            amounts: amounts({ paid: 1800 }),
          }),
        ),
      ),
    ).toBe('Chapería: pagado Bs 1.800 de Bs 12.000')
  })

  it('sin fila o sin presupuesto lo dice; con 0, «no lleva»; sin montos, nada', () => {
    expect(bodyworkPaidLine(null)).toBe('Chapería: sin presupuesto cargado')
    expect(
      bodyworkPaidLine(
        status({ hasRow: false, budgetAmount: null, budgetCurrency: null }),
      ),
    ).toBe('Chapería: sin presupuesto cargado')
    expect(bodyworkPaidLine(status({ budgetAmount: null }))).toBe(
      'Chapería: sin presupuesto cargado',
    )
    expect(bodyworkPaidLine(status({ budgetAmount: 0 }))).toBe(
      'Chapería: no lleva (presupuesto 0)',
    )
    expect(bodyworkPaidLine(status({ amounts: null }))).toBeNull()
  })
})
