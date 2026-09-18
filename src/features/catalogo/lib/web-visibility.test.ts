import { describe, expect, it } from 'vitest'
import {
  chinaWebVisibility,
  officeWebVisibility,
} from '@/features/catalogo/lib/web-visibility'

/**
 * Estos asserts espejan el `WHERE` de `web.vehiculos_china` y
 * `web.vehiculos_oficina` (hoy, `20260918120000_papelera_lectores.sql`). No son un
 * `sql-parity`: no leen el catálogo de Postgres, así que no pueden agarrar un
 * cambio de la vista por sí solos. Lo que sí hacen es fijar lo que la pantalla
 * le promete al usuario, para que cambiar una condición acá sea deliberado.
 */

const chinaOk = {
  isPublic: true,
  isActive: true,
  deletedAt: null,
  categoryActive: true,
  publicPriceUsd: 12500,
  imageCount: 3,
  showcaseOn: true,
}

const officeOk = {
  isPublic: true,
  isActive: true,
  deletedAt: null,
  status: 'available' as const,
  priceUsd: 9800,
  imageCount: 2,
  showcaseOn: true,
}

describe('chinaWebVisibility', () => {
  it('se ve cuando se cumplen las cinco condiciones de la vista', () => {
    const v = chinaWebVisibility(chinaOk)
    expect(v.published).toBe(true)
    expect(v.visible).toBe(true)
    expect(v.blockers).toEqual([])
    expect(v.warnings).toEqual([])
    expect(v.publicPrice).toContain('12')
  })

  it('sin publicar no se ve, pero tampoco inventa bloqueos', () => {
    const v = chinaWebVisibility({ ...chinaOk, isPublic: false })
    expect(v.published).toBe(false)
    expect(v.visible).toBe(false)
    expect(v.blockers).toEqual([])
  })

  it('un vehículo inactivo marcado como público no se ve, y lo dice', () => {
    const v = chinaWebVisibility({ ...chinaOk, isActive: false })
    expect(v.published).toBe(true)
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['inactive'])
  })

  it('la categoría inactiva bloquea (la vista cruza contra catalog_categories)', () => {
    const v = chinaWebVisibility({ ...chinaOk, categoryActive: false })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['category'])
  })

  it('la categoría sin resolver (null) no afirma nada', () => {
    const v = chinaWebVisibility({ ...chinaOk, categoryActive: null })
    expect(v.visible).toBe(true)
    expect(v.blockers).toEqual([])
  })

  it('en la papelera no se ve aunque siga marcado público (deleted_at IS NULL de la vista)', () => {
    const v = chinaWebVisibility({
      ...chinaOk,
      deletedAt: '2026-09-18T12:00:00Z',
    })
    expect(v.published).toBe(true)
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['trashed'])
  })

  it('show_china apagado bloquea aunque todo lo demás esté bien', () => {
    const v = chinaWebVisibility({ ...chinaOk, showcaseOn: false })
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['showcase'])
  })

  it('sin fotos y sin precio avisa qué va a ver el visitante, sin bloquear', () => {
    const v = chinaWebVisibility({
      ...chinaOk,
      imageCount: 0,
      publicPriceUsd: null,
    })
    expect(v.visible).toBe(true)
    expect(v.warnings.map((w) => w.key)).toEqual(['no-photos', 'no-price'])
    expect(v.publicPrice).toBe('Consultar precio')
  })
})

describe('officeWebVisibility', () => {
  it('se ve cuando se cumplen las cinco condiciones de la vista', () => {
    const v = officeWebVisibility(officeOk)
    expect(v.visible).toBe(true)
    expect(v.blockers).toEqual([])
  })

  it('reservado, vendido o retirado sale del sitio solo', () => {
    for (const status of ['reserved', 'sold', 'withdrawn'] as const) {
      const v = officeWebVisibility({ ...officeOk, status })
      expect(v.visible).toBe(false)
      expect(v.blockers.map((b) => b.key)).toEqual(['status'])
    }
  })

  it('en la papelera no se ve aunque siga marcado público y disponible', () => {
    const v = officeWebVisibility({
      ...officeOk,
      deletedAt: '2026-09-18T12:00:00Z',
    })
    expect(v.published).toBe(true)
    expect(v.visible).toBe(false)
    expect(v.blockers.map((b) => b.key)).toEqual(['trashed'])
  })

  it('acumula bloqueos en vez de quedarse con el primero', () => {
    const v = officeWebVisibility({
      ...officeOk,
      isActive: false,
      status: 'sold',
      showcaseOn: false,
    })
    expect(v.blockers.map((b) => b.key).sort()).toEqual([
      'inactive',
      'showcase',
      'status',
    ])
  })

  it('sin precio el visitante ve «Consultar precio»', () => {
    const v = officeWebVisibility({ ...officeOk, priceUsd: null })
    expect(v.publicPrice).toBe('Consultar precio')
    expect(v.warnings.map((w) => w.key)).toEqual(['no-price'])
  })
})
