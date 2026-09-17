import { describe, expect, it } from 'vitest'
import { usaWebVisibility } from '@/features/vehiculos/lib/web-visibility'

/**
 * Espeja el `WHERE` de `web.vehiculos_usa` (ver
 * `20260907123007_remote_schema.sql`). Lo que más importa acá es la doble
 * condición: `vehicles.is_public` Y `vehicle_states.is_public_listing`.
 */

const base = {
  isPublic: true,
  deletedAt: null,
  state: { name: 'En patio', isPublicListing: true, isActive: true },
  publicPriceUsd: 8400,
  imageCount: 4,
  showcaseOn: true,
}

describe('usaWebVisibility', () => {
  it('se ve con vehículo público y fase vitrina', () => {
    const v = usaWebVisibility(base)
    expect(v.visible).toBe(true)
    expect(v.blockers).toEqual([])
  })

  it('fase vitrina pero vehículo sin publicar: no se ve', () => {
    const v = usaWebVisibility({ ...base, isPublic: false })
    expect(v.published).toBe(false)
    expect(v.visible).toBe(false)
    expect(v.blockers).toEqual([])
  })

  it('vehículo publicado pero fase que no es vitrina: no se ve, y nombra la fase', () => {
    const v = usaWebVisibility({
      ...base,
      state: { name: 'En tránsito', isPublicListing: false, isActive: true },
    })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['state-not-listing'])
    expect(v.blockers[0]?.label).toContain('En tránsito')
  })

  it('fase jubilada bloquea aunque sea vitrina', () => {
    const v = usaWebVisibility({
      ...base,
      state: { name: 'En patio', isPublicListing: true, isActive: false },
    })
    expect(v.blockers.map((b) => b.key)).toEqual(['state-retired'])
  })

  it('sin fase asignada bloquea: la vista usa JOIN, no LEFT JOIN', () => {
    const v = usaWebVisibility({ ...base, state: null })
    expect(v.blockers.map((b) => b.key)).toEqual(['no-state'])
  })

  it('borrado bloquea siempre', () => {
    const v = usaWebVisibility({ ...base, deletedAt: '2026-09-01T00:00:00Z' })
    expect(v.blockers.map((b) => b.key)).toEqual(['deleted'])
  })

  it('show_usa apagado bloquea aunque todo lo demás esté bien', () => {
    const v = usaWebVisibility({ ...base, showcaseOn: false })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['showcase'])
  })

  it('sin fotos ni precio avisa, sin bloquear', () => {
    const v = usaWebVisibility({
      ...base,
      imageCount: 0,
      publicPriceUsd: null,
    })
    expect(v.visible).toBe(true)
    expect(v.warnings.map((w) => w.key)).toEqual(['no-photos', 'no-price'])
  })
})
