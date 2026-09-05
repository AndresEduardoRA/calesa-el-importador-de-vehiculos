import { describe, expect, it } from 'vitest'
import {
  leadTemperature,
  toLeadCardVM,
  type LeadCardVmContext,
} from '@/features/leads/lib/lead-card-vm'
import type { LeadSafe } from '@/types/database'

const NOW = new Date('2026-08-28T12:00:00.000Z')

function baseLead(overrides: Partial<LeadSafe> = {}): LeadSafe {
  return {
    id: 'lead-1',
    full_name: 'Juana Pérez',
    type: 'lead',
    created_by: 'advisor-1',
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    is_struck_by_me: false,
    is_favorite_by_me: false,
    address: null,
    age: null,
    city: 'Santa Cruz',
    country: 'Bolivia',
    creator_seq: 12,
    gender: null,
    last_follow_up_at: null,
    last_follow_up_summary: null,
    last_follow_up_type: null,
    notes: null,
    origin: 'facebook',
    origin_color: '#1877F2',
    origin_icon_name: 'facebook',
    origin_label: 'Facebook',
    phone_visible: true,
    primary_phone: '70000000',
    ...overrides,
  }
}

function baseCtx(
  overrides: Partial<LeadCardVmContext> = {},
): LeadCardVmContext {
  return {
    openOpportunities: 0,
    lastQuoteAmountUsd: null,
    creatorName: null,
    tags: [],
    isVisited: false,
    visitedAt: null,
    isLastVisited: false,
    isAdmin: false,
    currentProfileId: 'advisor-1',
    now: NOW,
    ...overrides,
  }
}

describe('leadTemperature', () => {
  it('es "none" sin seguimiento previo', () => {
    expect(leadTemperature(null)).toBe('none')
  })

  it('es "hot" para un seguimiento de hoy', () => {
    expect(leadTemperature(0)).toBe('hot')
  })

  it('es "hot" justo debajo del umbral (4 días)', () => {
    expect(leadTemperature(4)).toBe('hot')
  })

  it('es "warm" en el umbral bajo (5 días)', () => {
    expect(leadTemperature(5)).toBe('warm')
  })

  it('es "warm" para 6 días', () => {
    expect(leadTemperature(6)).toBe('warm')
  })

  it('es "cold" en el umbral alto (10 días)', () => {
    expect(leadTemperature(10)).toBe('cold')
  })

  it('es "cold" para 30 días', () => {
    expect(leadTemperature(30)).toBe('cold')
  })
})

describe('leadTemperature — monotonía (justifica el ORDER BY de leads-list.ts)', () => {
  // El listado de leads ordena por `last_follow_up_at` en SQL en vez de
  // traducir los umbrales hot/warm/cold a SQL (ver leads-list.ts, casos
  // 'temperatura'/'temperatura_calida'). Eso solo es correcto si más días
  // sin contacto nunca produce una temperatura "más caliente": esta prueba
  // es la que lo garantiza.
  const COLDNESS_RANK: Record<ReturnType<typeof leadTemperature>, number> = {
    hot: 0,
    warm: 1,
    cold: 2,
    none: 3,
  }

  it('a más días sin contacto, la temperatura nunca "calienta"', () => {
    for (let days = 0; days < 60; days++) {
      const current = COLDNESS_RANK[leadTemperature(days)]
      const nextDay = COLDNESS_RANK[leadTemperature(days + 1)]
      expect(nextDay).toBeGreaterThanOrEqual(current)
    }
  })

  it('"none" (sin seguimiento) es el caso más frío/urgente de todos', () => {
    for (let days = 0; days < 60; days++) {
      expect(COLDNESS_RANK.none).toBeGreaterThanOrEqual(
        COLDNESS_RANK[leadTemperature(days)],
      )
    }
  })
})

describe('toLeadCardVM', () => {
  it('sin seguimiento previo: lastFollowUp y staleness quedan en null/"none"', () => {
    const vm = toLeadCardVM(baseLead(), baseCtx())
    expect(vm.lastFollowUp).toBeNull()
    expect(vm.staleness).toEqual({
      daysSinceLastContact: null,
      temperature: 'none',
    })
  })

  it('seguimiento de hoy: daysAgo 0 y temperature "hot"', () => {
    const vm = toLeadCardVM(
      baseLead({
        last_follow_up_at: '2026-08-28T09:00:00.000Z',
        last_follow_up_summary: 'Llamada rápida',
        last_follow_up_type: 'call',
      }),
      baseCtx(),
    )
    expect(vm.lastFollowUp?.daysAgo).toBe(0)
    expect(vm.lastFollowUp?.summary).toBe('Llamada rápida')
    expect(vm.lastFollowUp?.type).toBe('call')
    expect(vm.lastFollowUp?.relativeLabel).not.toBe('')
    expect(vm.staleness.temperature).toBe('hot')
  })

  it('seguimiento de hace 6 días: temperature "warm"', () => {
    const vm = toLeadCardVM(
      baseLead({ last_follow_up_at: '2026-08-22T12:00:00.000Z' }),
      baseCtx(),
    )
    expect(vm.lastFollowUp?.daysAgo).toBe(6)
    expect(vm.staleness.temperature).toBe('warm')
  })

  it('seguimiento de hace 30 días: temperature "cold"', () => {
    const vm = toLeadCardVM(
      baseLead({ last_follow_up_at: '2026-07-29T12:00:00.000Z' }),
      baseCtx(),
    )
    expect(vm.lastFollowUp?.daysAgo).toBe(30)
    expect(vm.staleness.temperature).toBe('cold')
  })

  it('teléfono no visible: phoneVisible false y phone se deja tal cual (sin fallback de texto)', () => {
    const vm = toLeadCardVM(
      baseLead({ phone_visible: false, primary_phone: '70000000' }),
      baseCtx(),
    )
    expect(vm.contact.phoneVisible).toBe(false)
    expect(vm.contact.phone).toBe('70000000')
  })

  it('sin ciudad: city null, country se mantiene', () => {
    const vm = toLeadCardVM(
      baseLead({ city: null, country: 'Bolivia' }),
      baseCtx(),
    )
    expect(vm.contact.city).toBeNull()
    expect(vm.contact.country).toBe('Bolivia')
  })

  it('sin tags: tags queda como array vacío', () => {
    const vm = toLeadCardVM(baseLead(), baseCtx({ tags: [] }))
    expect(vm.tags).toEqual([])
  })

  it('creator_seq ausente: identity.code queda en null', () => {
    const vm = toLeadCardVM(baseLead({ creator_seq: null }), baseCtx())
    expect(vm.identity.code).toBeNull()
  })

  describe('permissions.canWrite (predicado de escritura, sin bypass de rol)', () => {
    it('phone_visible true → canWrite true, sea o no admin', () => {
      const vm = toLeadCardVM(
        baseLead({ phone_visible: true, created_by: 'advisor-2' }),
        baseCtx({ isAdmin: false, currentProfileId: 'advisor-1' }),
      )
      expect(vm.permissions.canWrite).toBe(true)
    })

    it('creador del lead → canWrite true aunque phone_visible sea false (defensa en profundidad)', () => {
      const vm = toLeadCardVM(
        baseLead({ phone_visible: false, created_by: 'advisor-1' }),
        baseCtx({ isAdmin: false, currentProfileId: 'advisor-1' }),
      )
      expect(vm.permissions.canWrite).toBe(true)
    })

    it('ni creador ni phone_visible → canWrite false, aunque sea admin (sin bypass de rol)', () => {
      const vm = toLeadCardVM(
        baseLead({ phone_visible: false, created_by: 'advisor-2' }),
        baseCtx({ isAdmin: true, currentProfileId: 'advisor-1' }),
      )
      expect(vm.permissions.canWrite).toBe(false)
    })
  })

  it('owner.name solo se completa si es admin y el lead no es propio', () => {
    const asOwner = toLeadCardVM(
      baseLead({ created_by: 'advisor-1' }),
      baseCtx({ isAdmin: true, currentProfileId: 'advisor-1' }),
    )
    expect(asOwner.owner.name).toBeNull()

    const asOtherAdvisor = toLeadCardVM(
      baseLead({ created_by: 'advisor-2' }),
      baseCtx({
        isAdmin: true,
        currentProfileId: 'advisor-1',
        creatorName: 'Marcos Rojas',
      }),
    )
    expect(asOtherAdvisor.owner.name).toBe('Marcos Rojas')

    const asNonAdmin = toLeadCardVM(
      baseLead({ created_by: 'advisor-2' }),
      baseCtx({
        isAdmin: false,
        currentProfileId: 'advisor-1',
        creatorName: 'Marcos Rojas',
      }),
    )
    expect(asNonAdmin.owner.name).toBeNull()
  })
})
