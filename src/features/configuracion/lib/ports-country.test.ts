import { describe, expect, it } from 'vitest'
import {
  NO_COUNTRY_LABEL,
  defaultActiveCountry,
  ensureActiveGroup,
  groupPortsByCountry,
} from '@/features/configuracion/lib/ports-country'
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

describe('groupPortsByCountry', () => {
  it('agrupa por país y cuenta disponibles', () => {
    const groups = groupPortsByCountry([
      makePort({ country: 'Chile', is_available: true }),
      makePort({ country: 'Chile', is_available: false }),
      makePort({ country: 'Estados Unidos', is_available: true }),
    ])
    expect(groups.map((g) => g.country)).toEqual(['Chile', 'Estados Unidos'])
    expect(groups[0]).toMatchObject({ availableCount: 1 })
    expect(groups[0]?.ports).toHaveLength(2)
    expect(groups[1]).toMatchObject({ availableCount: 1 })
  })

  it('ordena alfabéticamente y deja "Sin país" siempre al final', () => {
    const groups = groupPortsByCountry([
      makePort({ country: null }),
      makePort({ country: 'Estados Unidos' }),
      makePort({ country: 'Chile' }),
    ])
    expect(groups.map((g) => g.country)).toEqual([
      'Chile',
      'Estados Unidos',
      NO_COUNTRY_LABEL,
    ])
  })

  it('agrupa strings vacíos o solo blancos junto a null', () => {
    const groups = groupPortsByCountry([
      makePort({ country: '   ' }),
      makePort({ country: null }),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0]?.country).toBe(NO_COUNTRY_LABEL)
    expect(groups[0]?.ports).toHaveLength(2)
  })

  it('sin puertos no hay grupos', () => {
    expect(groupPortsByCountry([])).toEqual([])
  })
})

describe('defaultActiveCountry', () => {
  it('el primer país alfabético con puertos', () => {
    const groups = groupPortsByCountry([
      makePort({ country: 'Estados Unidos' }),
      makePort({ country: 'Chile' }),
    ])
    expect(defaultActiveCountry(groups)).toBe('Chile')
  })

  it('"Sin país" si es el único grupo', () => {
    const groups = groupPortsByCountry([makePort({ country: null })])
    expect(defaultActiveCountry(groups)).toBe(NO_COUNTRY_LABEL)
  })

  it('null si no hay ningún puerto', () => {
    expect(defaultActiveCountry([])).toBeNull()
  })
})

describe('ensureActiveGroup', () => {
  it('no toca nada si el país activo ya tiene grupo', () => {
    const groups = groupPortsByCountry([makePort({ country: 'Chile' })])
    expect(ensureActiveGroup(groups, 'Chile')).toEqual(groups)
  })

  it('agrega una pestaña vacía para un país sin puertos todavía', () => {
    const groups = groupPortsByCountry([makePort({ country: 'Chile' })])
    const withChina = ensureActiveGroup(groups, 'China')
    expect(withChina.map((g) => g.country)).toEqual(['Chile', 'China'])
    const china = withChina.find((g) => g.country === 'China')
    expect(china).toMatchObject({ ports: [], availableCount: 0 })
  })

  it('funciona igual partiendo de cero grupos', () => {
    expect(ensureActiveGroup([], 'Chile').map((g) => g.country)).toEqual([
      'Chile',
    ])
  })

  it('mantiene "Sin país" al final aunque el país activo entre en el medio', () => {
    const groups = groupPortsByCountry([
      makePort({ country: 'Chile' }),
      makePort({ country: null }),
    ])
    const result = ensureActiveGroup(groups, 'Argentina')
    expect(result.map((g) => g.country)).toEqual([
      'Argentina',
      'Chile',
      NO_COUNTRY_LABEL,
    ])
  })
})
