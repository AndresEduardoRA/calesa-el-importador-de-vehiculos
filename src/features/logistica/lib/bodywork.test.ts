import { describe, expect, it } from 'vitest'
import {
  bodyworkBudgetState,
  bodyworkConversionNotice,
  bodyworkPaidLine,
  bodyworkUnconvertedNotice,
  fmtBobPerUsd,
  fmtPaidPct,
  plataBodyworkHint,
  BODYWORK_THRESHOLD_LABEL,
  bodyworkThresholdDetail,
  bodyworkThresholdDetails,
  primaryBodyworkThreshold,
  withBodyworkDetail,
  type BodyworkAmounts,
  type BodyworkThreshold,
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
    thresholds: [],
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

function threshold(over: Partial<BodyworkThreshold> = {}): BodyworkThreshold {
  return {
    stateId: 's50',
    stateName: 'Chaperio',
    isCurrent: false,
    isBlocking: true,
    thresholdPct: 50,
    meets: false,
    ...over,
  }
}

describe('el umbral por fase (paso 3b)', () => {
  it('la etiqueta es la del catálogo, la que pone la base en el mensaje', () => {
    expect(BODYWORK_THRESHOLD_LABEL).toBe('Chapería pagada (umbral)')
  })

  it('el umbral que se nombra: el de la fase actual; si no pide, el de la primera que sigue', () => {
    const next = threshold({ stateId: 'a', thresholdPct: 50 })
    const current = threshold({
      stateId: 'b',
      isCurrent: true,
      thresholdPct: 80,
    })
    expect(primaryBodyworkThreshold(status({ thresholds: [next] }))).toBe(next)
    expect(
      primaryBodyworkThreshold(status({ thresholds: [current, next] })),
    ).toBe(current)
    expect(primaryBodyworkThreshold(status())).toBeNull()
  })

  it('a quien lee los pagos: «Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)»', () => {
    const s = status({
      budgetAmount: 2000,
      amounts: amounts({ paid: 600, paidPct: 30 }),
    })
    expect(plain(bodyworkThresholdDetail(s, threshold()))).toBe(
      'Pagado 30 % · esta fase pide 50 % (USD 600 de 2.000)',
    )
    expect(
      plain(
        bodyworkThresholdDetail(
          status({
            budgetAmount: 4200,
            budgetCurrency: 'BOB',
            amounts: amounts({ paid: 2100, paidPct: 50 }),
          }),
          threshold({ thresholdPct: 100 }),
        ),
      ),
    ).toBe('Pagado 50 % · esta fase pide 100 % (Bs 2.100 de 4.200)')
  })

  it('sin presupuesto, lo dice; a quien no lee los pagos, sólo el bit, sin cifras', () => {
    expect(
      bodyworkThresholdDetail(
        status({ budgetAmount: null, amounts: amounts({ paidPct: null }) }),
        threshold(),
      ),
    ).toBe('Sin presupuesto de chapería · esta fase pide 50 %')
    // Sin fila de chapería el dueño no recibe montos, pero sí el % de la fase: dice por qué.
    expect(
      bodyworkThresholdDetail(
        status({
          hasRow: false,
          budgetAmount: null,
          budgetCurrency: null,
          amounts: null,
        }),
        threshold(),
      ),
    ).toBe('Sin presupuesto de chapería · esta fase pide 50 %')
    const blind = bodyworkThresholdDetail(
      status({ amounts: null }),
      threshold({ thresholdPct: null }),
    )
    expect(blind).toBe('No cumple el pago mínimo de chapería')
    expect(blind).not.toMatch(/\d/)
  })

  it('si cumple, nada que decir; el mapa trae sólo las fases que no cumple', () => {
    expect(bodyworkThresholdDetail(status(), threshold({ meets: true }))).toBe(
      null,
    )
    expect(
      Object.keys(
        bodyworkThresholdDetails(
          status({
            thresholds: [
              threshold({ stateId: 'ok', meets: true }),
              threshold({ stateId: 'falta' }),
            ],
          }),
        ),
      ),
    ).toEqual(['falta'])
    expect(bodyworkThresholdDetails(null)).toEqual({})
  })

  it('el detalle va junto a la etiqueta en el motivo, sólo en la fase que la nombra', () => {
    const details = { s50: 'Pagado 30 % · esta fase pide 50 %' }
    expect(
      withBodyworkDetail(
        {
          s50: 'Falta: Booking / BL, Chapería pagada (umbral)',
          otra: 'Falta: Chapería pagada (umbral)',
        },
        details,
      ),
    ).toEqual({
      s50: 'Falta: Booking / BL, Chapería pagada (umbral) — Pagado 30 % · esta fase pide 50 %',
      otra: 'Falta: Chapería pagada (umbral)',
    })
    expect(
      withBodyworkDetail(
        { s50: ['Naviera', 'Chapería pagada (umbral)'] },
        details,
      ),
    ).toEqual({
      s50: [
        'Naviera',
        'Chapería pagada (umbral) — Pagado 30 % · esta fase pide 50 %',
      ],
    })
  })

  it('la carátula de Plata: «Chapería 30 % de 50 %» cuando una fase pide el umbral', () => {
    expect(plataBodyworkHint(status({ thresholds: [threshold()] }))).toBe(
      'Chapería 30 % de 50 %',
    )
    // Sin el % de la fase (quien no lee los pagos no recibe montos: no hay carátula).
    expect(plataBodyworkHint(status())).toBe('Chapería 30 %')
  })
})
