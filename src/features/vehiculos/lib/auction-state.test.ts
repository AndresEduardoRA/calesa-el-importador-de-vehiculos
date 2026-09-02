import { describe, expect, it } from 'vitest'
import { isAuctionOver, isSold } from './auction-state'

const NOW = Date.parse('2026-09-01T12:00:00Z')

describe('isAuctionOver', () => {
  it('sin fecha de remate no se afirma que pasó', () => {
    expect(isAuctionOver(null, NOW)).toBe(false)
    expect(isAuctionOver(undefined, NOW)).toBe(false)
  })

  it('una fecha ilegible no se afirma que pasó', () => {
    expect(isAuctionOver('no es una fecha', NOW)).toBe(false)
  })

  it('un remate futuro no pasó', () => {
    expect(isAuctionOver('2026-09-02T12:00:00Z', NOW)).toBe(false)
  })

  it('un remate anterior a ahora ya pasó', () => {
    expect(isAuctionOver('2026-08-31T12:00:00Z', NOW)).toBe(true)
  })

  it('el instante exacto del cierre ya cuenta como pasado', () => {
    expect(isAuctionOver('2026-09-01T12:00:00Z', NOW)).toBe(true)
  })
})

describe('isSold', () => {
  it('SOLD es vendido', () => {
    expect(isSold('SOLD')).toBe(true)
  })

  it('el resto de estados no son vendido, ni siquiera NO_SALE o CANCELLED', () => {
    const others = [
      'FUTURE',
      'PRE_BID',
      'LIVE',
      'NO_SALE',
      'CANCELLED',
      'PENDING',
      'UNKNOWN',
    ] as const
    for (const status of others) {
      expect(isSold(status)).toBe(false)
    }
  })

  it('sin estado no es vendido', () => {
    expect(isSold(null)).toBe(false)
  })
})
