import { describe, expect, it } from 'vitest'
import {
  countEquipoUsers,
  filterEquipoUsers,
  matchesEquipoFilter,
  matchesEquipoSearch,
} from '@/features/configuracion/lib/equipo-filters'
import type { Profile } from '@/types/database'

function makeUser(overrides: Partial<Profile> & { id: string }): Profile {
  return {
    address: null,
    avatar_url: null,
    bio: null,
    blocked_at: null,
    blocked_by: null,
    blocked_reason: null,
    created_at: '2026-01-01T00:00:00Z',
    email: 'persona@example.com',
    full_name: 'Persona Genérica',
    handle: null,
    is_active: true,
    is_blocked: false,
    is_public_profile: false,
    phone: null,
    public_sort_order: 0,
    public_specialties: [],
    public_started_at: null,
    public_title: null,
    public_whatsapp: null,
    role: 'advisor',
    social_fb: null,
    social_ig: null,
    social_tiktok: null,
    social_wa: null,
    social_x: null,
    social_yt: null,
    updated_at: '2026-01-01T00:00:00Z',
    website: null,
    ...overrides,
  }
}

describe('matchesEquipoSearch', () => {
  it('matchea por nombre, sin distinguir mayúsculas ni acentos', () => {
    const u = makeUser({ id: '1', full_name: 'Andrea Peñaloza' })
    expect(matchesEquipoSearch(u, 'penaloza')).toBe(true)
    expect(matchesEquipoSearch(u, 'PEÑALOZA')).toBe(true)
    expect(matchesEquipoSearch(u, 'andrea')).toBe(true)
  })

  it('matchea por correo', () => {
    const u = makeUser({ id: '1', email: 'carlos.mendoza@example.com' })
    expect(matchesEquipoSearch(u, 'carlos.mendoza')).toBe(true)
    expect(matchesEquipoSearch(u, 'nadie')).toBe(false)
  })

  it('una búsqueda vacía no filtra nada', () => {
    const u = makeUser({ id: '1' })
    expect(matchesEquipoSearch(u, '')).toBe(true)
    expect(matchesEquipoSearch(u, '   ')).toBe(true)
  })
})

describe('matchesEquipoFilter', () => {
  it('"all" no filtra', () => {
    expect(matchesEquipoFilter(makeUser({ id: '1' }), 'all')).toBe(true)
  })

  it('"blocked" mira is_blocked', () => {
    expect(
      matchesEquipoFilter(makeUser({ id: '1', is_blocked: true }), 'blocked'),
    ).toBe(true)
    expect(
      matchesEquipoFilter(makeUser({ id: '1', is_blocked: false }), 'blocked'),
    ).toBe(false)
  })

  it('una key de rol filtra por profiles.role', () => {
    expect(
      matchesEquipoFilter(makeUser({ id: '1', role: 'owner' }), 'owner'),
    ).toBe(true)
    expect(
      matchesEquipoFilter(makeUser({ id: '1', role: 'advisor' }), 'owner'),
    ).toBe(false)
  })
})

describe('filterEquipoUsers', () => {
  it('combina búsqueda y filtro', () => {
    const users = [
      makeUser({ id: '1', full_name: 'Carlos Mendoza', role: 'owner' }),
      makeUser({ id: '2', full_name: 'Laura Quispe', role: 'advisor' }),
      makeUser({ id: '3', full_name: 'Andrea Peñaloza', role: 'advisor' }),
    ]
    expect(filterEquipoUsers(users, '', 'advisor').map((u) => u.id)).toEqual([
      '2',
      '3',
    ])
    expect(
      filterEquipoUsers(users, 'laura', 'advisor').map((u) => u.id),
    ).toEqual(['2'])
    expect(filterEquipoUsers(users, 'zzz', 'all')).toEqual([])
  })
})

describe('countEquipoUsers', () => {
  it('cuenta por rol y bloqueados sobre la lista completa', () => {
    const users = [
      makeUser({ id: '1', role: 'owner' }),
      makeUser({ id: '2', role: 'advisor', is_blocked: true }),
      makeUser({ id: '3', role: 'advisor' }),
    ]
    expect(countEquipoUsers(users)).toEqual({
      all: 3,
      blocked: 1,
      byRole: { owner: 1, advisor: 2 },
    })
  })

  it('con un solo usuario en la base', () => {
    const users = [makeUser({ id: '1', role: 'owner' })]
    expect(countEquipoUsers(users)).toEqual({
      all: 1,
      blocked: 0,
      byRole: { owner: 1 },
    })
  })

  it('con la lista vacía', () => {
    expect(countEquipoUsers([])).toEqual({ all: 0, blocked: 0, byRole: {} })
  })
})
