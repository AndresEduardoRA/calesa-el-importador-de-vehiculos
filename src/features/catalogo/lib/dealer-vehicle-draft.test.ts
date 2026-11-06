import { describe, expect, it } from 'vitest'
import type { DealerVehicle } from '@/types/database'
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
    expect(p.dealer_price_new_usd).toBeNull()
    expect(p.dealer_price_used_usd).toBeNull()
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
    [{ dealer_price_new_usd: 0 }, 'precio nuevo'],
    [{ dealer_price_new_usd: -10 }, 'precio nuevo'],
    [{ dealer_price_used_usd: 0 }, 'precio usado'],
    [{ dealer_price_used_usd: -10 }, 'precio usado'],
    [{ dealer_price_at: '2026-11-04' }, 'al menos un precio'],
    [{ dealer_price_new_usd: 31500, dealer_price_at: '04/11/2026' }, 'fecha'],
  ])('rechaza %j', (patch, word) => {
    expect(invalidDealerPayload({ ...ok, ...patch })).toContain(word)
  })
  it.each([
    [{ dealer_price_new_usd: 31500, dealer_price_at: '2026-11-04' }],
    [{ dealer_price_used_usd: 24000, dealer_price_at: '2026-11-04' }],
    [{ dealer_price_new_usd: 31500, dealer_price_used_usd: 24000 }],
    [
      {
        dealer_price_new_usd: 31500,
        dealer_price_used_usd: 24000,
        dealer_price_at: '2026-11-04',
      },
    ],
  ])('acepta %j (un precio sin fecha también: la pone el trigger)', (patch) => {
    expect(invalidDealerPayload({ ...ok, ...patch })).toBeNull()
  })
  it('lee y vuelve a escribir los dos precios de una ficha', () => {
    const draft = dealerDraftFromVehicle({
      ...({} as DealerVehicle),
      title: 'RAV4',
      vehicle_type: 'auto',
      dealer_price_new_usd: 31500,
      dealer_price_used_usd: null,
      dealer_price_at: '2026-11-04',
    })
    expect(draft.dealer_price_new_usd).toBe('31500')
    expect(draft.dealer_price_used_usd).toBe('')
    const p = dealerDraftToPayload({ ...draft, dealer_price_used_usd: '24000' })
    expect(p.dealer_price_new_usd).toBe(31500)
    expect(p.dealer_price_used_usd).toBe(24000)
    expect(p.dealer_price_at).toBe('2026-11-04')
  })
})

describe('fmtDealerPriceDate', () => {
  it('escribe dd/mm/aaaa sin pasar por un Date', () => {
    expect(fmtDealerPriceDate('2026-11-04')).toBe('04/11/2026')
    expect(fmtDealerPriceDate(null)).toBe('')
  })
})
