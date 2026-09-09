import { describe, expect, it } from 'vitest'
import { boliviaMonthRange, monthsEndingAt, shiftMonth } from './bolivia-month'

describe('shiftMonth', () => {
  it('avanza y retrocede dentro del mismo año', () => {
    expect(shiftMonth('2026-08', 1)).toBe('2026-09')
    expect(shiftMonth('2026-08', -3)).toBe('2026-05')
  })

  it('cruza diciembre en los dos sentidos', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-01', -13)).toBe('2024-12')
  })

  it('salta más de un año', () => {
    expect(shiftMonth('2026-09', 24)).toBe('2028-09')
    expect(shiftMonth('2026-09', -24)).toBe('2024-09')
  })
})

describe('boliviaMonthRange', () => {
  it('devuelve el 1 del mes y el 1 del siguiente (exclusivo)', () => {
    expect(boliviaMonthRange('2026-09')).toEqual({
      month: '2026-09',
      monthStart: '2026-09-01',
      nextMonthStart: '2026-10-01',
    })
  })

  it('cierra diciembre contra enero del año siguiente', () => {
    expect(boliviaMonthRange('2026-12').nextMonthStart).toBe('2027-01-01')
  })
})

describe('monthsEndingAt', () => {
  it('devuelve la serie del más viejo al más nuevo, terminando en el mes dado', () => {
    expect(monthsEndingAt('2026-09', 6)).toEqual([
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
    ])
  })

  it('cruza el fin de año', () => {
    expect(monthsEndingAt('2027-01', 3)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ])
  })
})
