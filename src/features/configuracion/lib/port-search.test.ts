import { describe, expect, it } from 'vitest'
import {
  parseCoords,
  resolveSearch,
} from '@/features/configuracion/lib/port-search'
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

const iquique = makePort({
  name: 'Puerto de Iquique',
  code: 'CLIQQ',
  city: 'Iquique',
  country: 'Chile',
  latitude: -20.22,
  longitude: -70.14,
  is_available: true,
})
const longBeach = makePort({
  name: 'Puerto de Long Beach',
  code: 'USLGB',
  city: 'Long Beach',
  country: 'Estados Unidos',
  latitude: 33.77,
  longitude: -118.19,
  is_available: true,
})

describe('parseCoords', () => {
  it('reconoce lat,lng con coma', () => {
    expect(parseCoords('-20.2087, -70.1526')).toEqual({
      lat: -20.2087,
      lng: -70.1526,
    })
  })

  it('acepta punto y coma o espacio como separador', () => {
    expect(parseCoords('-20.2087; -70.1526')).toEqual({
      lat: -20.2087,
      lng: -70.1526,
    })
    expect(parseCoords('-20.2087 -70.1526')).toEqual({
      lat: -20.2087,
      lng: -70.1526,
    })
  })

  it('invierte lat/lng cuando sólo funciona al revés', () => {
    // 120 no cabe en ±90 (no puede ser latitud) pero sí en ±180 → es la lng;
    // 45 sí cabe en ±90 → es la lat, aunque venga primero en el texto.
    expect(parseCoords('120, 45')).toEqual({ lat: 45, lng: 120 })
  })

  it('no confunde el nombre de un puerto con coordenadas', () => {
    expect(parseCoords('Puerto de Iquique')).toBeNull()
  })

  it('rechaza un par que no cabe en ningún orden', () => {
    expect(parseCoords('200, 200')).toBeNull()
  })
})

describe('resolveSearch', () => {
  const ports = [iquique, longBeach]

  it('coordenadas: reconoce y calcula el más cercano', () => {
    const r = resolveSearch('-20.2087, -70.1526', ports)
    expect(r.kind).toBe('coordinates')
    if (r.kind === 'coordinates') {
      expect(r.near?.port.code).toBe('CLIQQ')
      expect(r.hint).toContain('Coordenadas reconocidas')
    }
  })

  it('coordenadas en otro país: el hint dice el salto', () => {
    // Punto cerca de Long Beach mientras se supone activo Chile.
    const r = resolveSearch('33.7, -118.2', ports)
    expect(r.kind).toBe('coordinates')
    if (r.kind === 'coordinates') {
      expect(r.near?.port.code).toBe('USLGB')
      expect(r.hint).toContain('el más cercano está en Estados Unidos')
    }
  })

  it('puerto conocido: coincide por nombre, código o ciudad', () => {
    expect(resolveSearch('CLIQQ', ports)).toMatchObject({
      kind: 'port',
      hint: 'Coincide con CLIQQ',
    })
    expect(resolveSearch('iquique', ports)).toMatchObject({ kind: 'port' })
    expect(resolveSearch('long beach', ports)).toMatchObject({
      kind: 'port',
      hint: 'Coincide con USLGB',
    })
  })

  it('lugar conocido — ciudad: mueve el mapa y calcula el más cercano', () => {
    const r = resolveSearch('Santiago', ports)
    expect(r.kind).toBe('city')
    if (r.kind === 'city') {
      expect(r.cc).toBe('CL')
      expect(r.near?.port.code).toBe('CLIQQ')
      expect(r.hint).toBe('Lugar: Santiago')
    }
  })

  it('lugar conocido — país: sólo cambia de pestaña, sin pin', () => {
    const r = resolveSearch('Chile', ports)
    expect(r).toEqual({ kind: 'country', cc: 'CL', hint: 'País: Chile' })
  })

  it('puertos antes que lugares: "Iquique" es puerto, no ciudad de referencia', () => {
    const r = resolveSearch('Iquique', ports)
    expect(r.kind).toBe('port')
  })

  it('texto libre: no matchea nada conocido', () => {
    expect(resolveSearch('xyz-no-existe', ports)).toEqual({
      kind: 'text',
      query: 'xyz-no-existe',
    })
  })

  it('vacío', () => {
    expect(resolveSearch('', ports)).toEqual({ kind: 'empty' })
    expect(resolveSearch('   ', ports)).toEqual({ kind: 'empty' })
  })
})
