import { describe, expect, it } from 'vitest'
import { computeProfileCompleteness } from './profile-completeness'
import type { Profile } from '@/types/database'

function makeProfile(overrides: Partial<Profile> = {}): Profile {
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
    id: '00000000-0000-0000-0000-000000000000',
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

describe('computeProfileCompleteness', () => {
  it('perfil recién creado (0/12): 0% y lista los primeros faltantes con "y N más"', () => {
    const result = computeProfileCompleteness(makeProfile())
    expect(result.percent).toBe(0)
    expect(result.completedCount).toBe(0)
    expect(result.totalCount).toBe(12)
    expect(result.missingMessage).toBe(
      'Falta foto de perfil, teléfono y 10 más.',
    )
  })

  it('perfil completo (12/12): 100% y sin mensaje de faltantes', () => {
    const result = computeProfileCompleteness(
      makeProfile({
        avatar_url: 'https://x/a.webp',
        phone: '+59171234567',
        address: 'Santa Cruz',
        bio: 'Bio',
        handle: 'persona',
        website: 'persona.com',
        social_fb: 'persona',
        social_ig: 'persona',
        social_wa: '+59171234567',
        social_x: 'persona',
        social_tiktok: 'persona',
        social_yt: 'persona',
      }),
    )
    expect(result.percent).toBe(100)
    expect(result.completedCount).toBe(12)
    expect(result.missingMessage).toBeNull()
  })

  it('campos vacíos ("") cuentan como faltantes, no solo null', () => {
    const result = computeProfileCompleteness(makeProfile({ bio: '   ' }))
    expect(result.missingLabels).toContain('bio')
  })

  it('con pocos faltantes, los lista todos sin "y N más"', () => {
    const result = computeProfileCompleteness(
      makeProfile({
        avatar_url: 'https://x/a.webp',
        phone: '+59171234567',
        address: 'Santa Cruz',
        bio: 'Bio',
        handle: 'persona',
        website: 'persona.com',
        social_fb: 'persona',
        social_ig: 'persona',
        social_wa: '+59171234567',
        social_x: 'persona',
        // social_tiktok y social_yt quedan sin llenar
      }),
    )
    expect(result.missingMessage).toBe('Falta TikTok y YouTube.')
  })
})
