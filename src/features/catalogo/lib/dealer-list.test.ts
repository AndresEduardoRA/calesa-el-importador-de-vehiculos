import { describe, expect, it } from 'vitest'
import {
  appendDealerPage,
  dealerRowOf,
  dealerSearchState,
  nextPageLimit,
  renderCapReached,
} from '@/features/catalogo/lib/dealer-list'
import {
  DEALER_VEHICLES_MAX_PAGE,
  DEALER_VEHICLES_PAGE_SIZE,
  DEALER_VEHICLES_RENDER_CAP,
} from '@/features/catalogo/lib/dealer-vehicle-limits'
import type {
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'

function row(n: number): DealerVehicleRow {
  return {
    id: `id-${n}`,
    title: `Ficha ${n}`,
    brand: null,
    model: null,
    year: null,
    vehicle_type: 'auto',
    dealer_price_new_usd: null,
    dealer_price_used_usd: null,
    dealer_price_at: null,
    dealer_name: null,
    is_active: true,
    created_at: `2026-11-04T10:00:00.${String(n).padStart(6, '0')}+00:00`,
    cover_url: null,
  }
}

const rows = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => row(from + i))

describe('dealerSearchState', () => {
  it('distingue la lista, el término corto y la búsqueda', () => {
    expect(dealerSearchState('')).toBe('list')
    expect(dealerSearchState('   ')).toBe('list')
    expect(dealerSearchState('to')).toBe('too-short')
    expect(dealerSearchState(' to ')).toBe('too-short')
    expect(dealerSearchState('toy')).toBe('search')
  })
})

describe('nextPageLimit', () => {
  it('pide una página entera mientras quepa', () => {
    expect(nextPageLimit(0)).toBe(DEALER_VEHICLES_PAGE_SIZE)
  })
  it('no pasa del tope de dibujo', () => {
    expect(nextPageLimit(DEALER_VEHICLES_RENDER_CAP - 5)).toBe(5)
    expect(nextPageLimit(DEALER_VEHICLES_RENDER_CAP)).toBe(0)
    expect(nextPageLimit(DEALER_VEHICLES_RENDER_CAP + 7)).toBe(0)
  })
  it('una página nunca supera el tope de la RPC', () => {
    expect(DEALER_VEHICLES_PAGE_SIZE + 1).toBeLessThanOrEqual(
      DEALER_VEHICLES_MAX_PAGE,
    )
  })
})

describe('appendDealerPage', () => {
  it('la fila de más dice que hay otra página y no se dibuja', () => {
    const res = appendDealerPage([], rows(1, 13), 12)
    expect(res.rows).toHaveLength(12)
    expect(res.hasMore).toBe(true)
  })
  it('sin fila de más, es la última página', () => {
    const res = appendDealerPage(rows(1, 12), rows(13, 20), 12)
    expect(res.rows).toHaveLength(20)
    expect(res.hasMore).toBe(false)
  })
  it('no repite una ficha que el borde ya trajo', () => {
    const res = appendDealerPage(rows(1, 12), rows(12, 24), 12)
    expect(res.rows.map((r) => r.id)).toEqual(rows(1, 23).map((r) => r.id))
  })
})

describe('renderCapReached', () => {
  it('sólo si hay más y ya se dibujó el tope', () => {
    expect(renderCapReached(DEALER_VEHICLES_RENDER_CAP, true)).toBe(true)
    expect(renderCapReached(DEALER_VEHICLES_RENDER_CAP, false)).toBe(false)
    expect(renderCapReached(DEALER_VEHICLES_RENDER_CAP - 1, true)).toBe(false)
  })
})

describe('dealerRowOf', () => {
  it('la ficha entera como una fila de la lista, con la primera foto de portada', () => {
    const base = row(1)
    const detail = {
      vehicle: {
        ...base,
        dealer_price_new_usd: 21500,
        dealer_price_used_usd: 17000,
        dealer_price_at: '2026-11-04',
        color: 'Rojo',
        vin: 'ABC',
      },
      images: [
        { id: 'a', url: 'https://x/a.webp', sort_order: 0 },
        { id: 'b', url: 'https://x/b.webp', sort_order: 1 },
      ],
      creatorName: 'Ana',
    } as unknown as DealerVehicleDetail
    expect(dealerRowOf(detail)).toEqual({
      ...base,
      dealer_price_new_usd: 21500,
      dealer_price_used_usd: 17000,
      dealer_price_at: '2026-11-04',
      cover_url: 'https://x/a.webp',
    })
    expect(dealerRowOf({ ...detail, images: [] }).cover_url).toBeNull()
  })
})
