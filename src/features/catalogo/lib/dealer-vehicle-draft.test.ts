import { describe, expect, it } from 'vitest'
import {
  dealerDraftFromVehicle,
  dealerDraftToPayload,
  fmtDealerPriceDate,
  invalidDealerPayload,
} from '@/features/catalogo/lib/dealer-vehicle-draft'

describe('dealerDraftToPayload', () => {
  it('un draft vacío con título es un alta mínima: tipo auto, nada más', () => {
    const draft = { ...dealerDraftFromVehicle(null), title: '  RAV4  ' }
    const p = dealerDraftToPayload(draft)
    expect(p.title).toBe('RAV4')
    expect(p.vehicle_type).toBe('auto')
    expect(p.dealer_price_usd).toBeNull()
    expect(p.dealer_price_at).toBeNull()
    expect(invalidDealerPayload(p)).toBeNull()
  })
})

describe('invalidDealerPayload', () => {
  const ok = dealerDraftToPayload({
    ...dealerDraftFromVehicle(null),
    title: 'Toyota RAV4',
  })
  it.each([
    [{ title: ' ' }, 'título'],
    [{ year: 1899 }, 'año'],
    [{ year: 2101 }, 'año'],
    [{ mileage_mi: -1 }, 'millas'],
    [{ listing_url: 'ftp://x' }, 'enlace'],
    [{ dealer_price_usd: 0 }, 'precio'],
    [{ dealer_price_at: '2026-11-04' }, 'fecha'],
  ])('rechaza %j', (patch, word) => {
    expect(invalidDealerPayload({ ...ok, ...patch })).toContain(word)
  })
  it('acepta precio con su fecha', () => {
    expect(
      invalidDealerPayload({
        ...ok,
        dealer_price_usd: 31500,
        dealer_price_at: '2026-11-04',
      }),
    ).toBeNull()
  })
})

describe('fmtDealerPriceDate', () => {
  it('escribe dd/mm/aaaa sin pasar por un Date', () => {
    expect(fmtDealerPriceDate('2026-11-04')).toBe('04/11/2026')
    expect(fmtDealerPriceDate(null)).toBe('')
  })
})
