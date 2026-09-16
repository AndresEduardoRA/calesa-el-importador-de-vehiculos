import { describe, expect, it } from 'vitest'
import {
  distanceKm,
  nearestPort,
} from '@/features/configuracion/lib/geo-distance'
import type { Port } from '@/types/database'

function makePort(overrides: Partial<Port> = {}): Port {
  return {
    id: crypto.randomUUID(),
    name: 'Puerto de prueba',
    code: null,
    country: 'Chile',
    city: null,
    address: null,
    notes: null,
    latitude: 0,
    longitude: 0,
    area: null,
    color: '#3b82f6',
    is_available: true,
    created_by: 'user-1',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

describe('distanceKm', () => {
  it('mismo punto = 0', () => {
    expect(
      distanceKm({ lat: -33.45, lng: -70.67 }, { lat: -33.45, lng: -70.67 }),
    ).toBe(0)
  })

  it('Santiago–Iquique, referencia ~1580 km en línea recta', () => {
    const d = distanceKm(
      { lat: -33.45, lng: -70.67 },
      { lat: -20.22, lng: -70.14 },
    )
    expect(d).toBeGreaterThan(1450)
    expect(d).toBeLessThan(1550)
  })
})

describe('nearestPort', () => {
  const santiago = { lat: -33.45, lng: -70.67 }

  it('excluye los puertos no disponibles — recomendar uno que no se puede usar es peor que no recomendar', () => {
    const near = makePort({
      name: 'Cerca pero deshabilitado',
      latitude: -33.5,
      longitude: -70.7,
      is_available: false,
    })
    const far = makePort({
      name: 'Lejos pero disponible',
      latitude: -20.22,
      longitude: -70.14,
      is_available: true,
    })
    const result = nearestPort(santiago, [near, far])
    expect(result?.port.name).toBe('Lejos pero disponible')
  })

  it('elige el más cercano entre varios disponibles', () => {
    const a = makePort({ name: 'A', latitude: -33.5, longitude: -70.7 })
    const b = makePort({ name: 'B', latitude: -23.65, longitude: -70.4 })
    const result = nearestPort(santiago, [b, a])
    expect(result?.port.name).toBe('A')
  })

  it('null si no hay ningún puerto disponible', () => {
    const onlyDisabled = makePort({ is_available: false })
    expect(nearestPort(santiago, [onlyDisabled])).toBeNull()
  })

  it('null con lista vacía', () => {
    expect(nearestPort(santiago, [])).toBeNull()
  })

  it('descarta coordenadas no finitas (guard defensivo)', () => {
    const bad = makePort({ latitude: Number.NaN, longitude: -70.7 })
    const good = makePort({ name: 'Bueno', latitude: -23.65, longitude: -70.4 })
    const result = nearestPort(santiago, [bad, good])
    expect(result?.port.name).toBe('Bueno')
  })
})
