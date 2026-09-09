import { describe, expect, it } from 'vitest'
import {
  buildFinanceHeadline,
  type FinanceHeadlineInput,
} from './finance-headline'

function input(
  overrides: Partial<FinanceHeadlineInput> = {},
): FinanceHeadlineInput {
  return {
    month: '2026-08',
    isCurrentMonth: false,
    closedSales: 7,
    quotedRows: 7,
    quotedUsd: 134300,
    quotedRealCostUsd: 133440,
    profitUsd: 18300,
    monthExpenseUsd: 86400,
    receivableUsd: 38900,
    committedUsd: 52600,
    committedVehicles: 31,
    overBudget: 3,
    measuredInProgress: 6,
    ...overrides,
  }
}

describe('buildFinanceHeadline', () => {
  it('etiqueta el período según sea el mes en curso o uno cerrado', () => {
    expect(buildFinanceHeadline(input()).periodLabel).toBe(
      'agosto 2026 · mes cerrado',
    )
    expect(
      buildFinanceHeadline(input({ isCurrentMonth: true })).periodLabel,
    ).toBe('agosto 2026 · en curso')
  })

  it('dice de qué lado del presupuesto cerró el mes', () => {
    expect(buildFinanceHeadline(input()).titular).toContain('por debajo')
    expect(
      buildFinanceHeadline(input({ quotedRealCostUsd: 140000 })).titular,
    ).toContain('por encima')
  })

  it('compara SOLO las ventas con cotización, y dice cuántas son', () => {
    // 16 de 20 sin cotización es el caso real de la base local: si el titular
    // restara el costo del mes entero al cotizado de 4, diría "nos pasamos"
    // por la sola ausencia de cotizaciones.
    const { titular } = buildFinanceHeadline(
      input({
        closedSales: 20,
        quotedRows: 4,
        quotedUsd: 75800,
        quotedRealCostUsd: 11876,
      }),
    )
    expect(titular).toContain('$75,800')
    expect(titular).toContain('$11,876')
    expect(titular).toContain('(4 de 20 con cotización activa)')
    expect(titular).toContain('por debajo')
  })

  it('sin ninguna cotización activa, no inventa la comparación', () => {
    const { titular, bajada } = buildFinanceHeadline(
      input({
        closedSales: 20,
        quotedRows: 0,
        quotedUsd: 0,
        quotedRealCostUsd: 0,
      }),
    )
    expect(titular).not.toContain('Cotizamos')
    expect(titular).toContain('20 ventas y $18,300 de ganancia')
    expect(bajada).toContain('no hay contra qué medir la desviación')
  })

  it('un mes sin ventas pero con gasto lidera con el gasto', () => {
    const { titular } = buildFinanceHeadline(
      input({ closedSales: 0, monthExpenseUsd: 19750, month: '2026-09' }),
    )
    expect(titular).toBe(
      'Van $19,750 de gasto en septiembre 2026 y todavía ninguna venta cerrada.',
    )
  })

  it('un mes enteramente vacío lo dice, en vez de mostrar ceros', () => {
    const { titular } = buildFinanceHeadline(
      input({ closedSales: 0, monthExpenseUsd: 0, month: '2026-09' }),
    )
    expect(titular).toBe(
      'septiembre 2026 todavía no registra ventas cerradas ni gasto cargado.',
    )
    expect(titular).not.toContain('$0')
  })

  it('la bajada marca como "hoy" lo que no depende del mes elegido', () => {
    const { bajada } = buildFinanceHeadline(input())
    expect(bajada).toContain('Hoy, $52,600 están parados en 31 vehículos')
  })

  it('no muestra cobranza ni desviación cuando no hay nada que mostrar', () => {
    const { bajada } = buildFinanceHeadline(
      input({ receivableUsd: 0, measuredInProgress: 0, committedVehicles: 0 }),
    )
    expect(bajada).not.toContain('sin cobrar')
    expect(bajada).not.toContain('en curso')
    expect(bajada).toContain('No hay plata parada')
  })

  it('concuerda el singular con un solo vehículo y una sola venta', () => {
    const { titular, bajada } = buildFinanceHeadline(
      input({ closedSales: 1, committedVehicles: 1, overBudget: 1 }),
    )
    expect(bajada).toContain('1 venta y')
    expect(bajada).toContain('está parado en 1 vehículo')
    expect(bajada).toContain('1 ya se pasó')
    expect(titular).toContain('agosto 2026 cerró')
  })
})
