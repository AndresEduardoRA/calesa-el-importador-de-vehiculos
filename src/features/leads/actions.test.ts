import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mockea la dependencia (Supabase + el único helper de ámbito que consumen
// estas actions), no la lógica bajo prueba:
// `createOpportunity`/`changeOpportunityState`/`transferLeadOwnership` son
// las tres actions que hoy dependen 100% del RPC para frenar a un admin/owner
// sin pertenencia sobre el lead — acá se prueba el gate de app que se agrega
// antes de llegar al RPC. Se mockea `canWriteLead` directamente (no
// `getOwnedLeadIds`, que es una llamada interna del mismo módulo y un mock
// parcial no la reescribe) — su propia lógica es un `.length > 0` trivial
// sobre un helper ya usado en producción para el ámbito de lectura.
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/leads/queries/lead-scope', () => ({
  canWriteLead: vi.fn(),
}))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import { canWriteLead } from '@/features/leads/queries/lead-scope'
import {
  createOpportunity,
  changeOpportunityState,
  transferLeadOwnership,
  grantLeadPortalAccess,
  revokeLeadPortalAccess,
} from './actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

function fakeSupabase(options: {
  userId?: string | null
  oppLeadId?: string | null
  oppLookupFails?: boolean
  rpcData?: unknown
}): FakeSupabase {
  const rpc = vi
    .fn()
    .mockResolvedValue({ data: options.rpcData ?? 'new-id', error: null })
  const from = vi.fn().mockReturnValue({
    select: () => ({
      eq: () => ({
        single: () =>
          Promise.resolve(
            options.oppLookupFails || options.oppLeadId == null
              ? { data: null, error: { message: 'not found' } }
              : { data: { lead_id: options.oppLeadId }, error: null },
          ),
      }),
    }),
    upsert: vi.fn().mockResolvedValue({ error: null }),
  })
  return {
    auth: {
      getClaims: vi.fn().mockResolvedValue({
        data:
          options.userId != null ? { claims: { sub: options.userId } } : null,
        error: null,
      }),
    },
    rpc,
    from,
  } as unknown as FakeSupabase
}

describe('leads/actions.ts — gate de escritura sobre el lead', () => {
  beforeEach(() => {
    vi.mocked(canWriteLead).mockReset()
  })

  // El gate solo mira `auth.getClaims()` (identidad real) + `canWriteLead`
  // (pertenencia real). Nunca lee el rol ni la perspectiva simulada, así que
  // "admin sin pertenencia" y "admin simulando asesor" son el mismo caso acá:
  // ambos llegan a `auth.getClaims()` con el id real del admin, y
  // `canWriteLead` da `false` igual.

  describe('createOpportunity', () => {
    it('sin pertenencia sobre el lead: error, y no llega a llamar al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await createOpportunity('lead-1', null, null, null)

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('con pertenencia vigente: sigue el flujo normal', async () => {
      const supabase = fakeSupabase({ userId: 'advisor-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await createOpportunity('lead-1', null, null, null)

      expect(result).toEqual({ ok: true, id: 'new-id' })
      expect(supabase.rpc).toHaveBeenCalledWith(
        'create_opportunity',
        expect.objectContaining({ p_lead_id: 'lead-1' }),
      )
    })
  })

  describe('changeOpportunityState', () => {
    it('el leadId lo manda el llamante aparte del opportunityId: el gate no confía en ese leadId, resuelve el lead real de la oportunidad', async () => {
      // Un admin dueño de "lead-mio" intenta mover una oportunidad que en
      // realidad pertenece a "lead-ajeno" — si el gate confiara en el
      // `leadId` del parámetro en vez de resolverlo desde la oportunidad,
      // esto pasaría el gate igual.
      const supabase = fakeSupabase({
        userId: 'admin-1',
        oppLeadId: 'lead-ajeno',
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockImplementation((_profileId, leadId) =>
        Promise.resolve(leadId === 'lead-mio'),
      )

      const result = await changeOpportunityState(
        'lead-mio',
        'opp-1',
        'stage-2',
        null,
      )

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('con pertenencia vigente sobre el lead real de la oportunidad: sigue el flujo normal', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLeadId: 'lead-1',
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await changeOpportunityState(
        'lead-1',
        'opp-1',
        'stage-2',
        null,
      )

      expect(result).toEqual({ ok: true })
      expect(supabase.rpc).toHaveBeenCalledWith(
        'change_opportunity_stage',
        expect.objectContaining({ p_opportunity_id: 'opp-1' }),
      )
    })

    it('oportunidad cuyo lead ya no existe: error, sin llamar al RPC', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLookupFails: true,
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const result = await changeOpportunityState(
        'lead-1',
        'opp-1',
        'stage-2',
        null,
      )

      expect(result).toEqual({ error: 'Oportunidad no encontrada' })
      expect(supabase.rpc).not.toHaveBeenCalled()
      expect(canWriteLead).not.toHaveBeenCalled()
    })
  })

  describe('transferLeadOwnership', () => {
    it('sin pertenencia sobre el lead (incluye al owner del sistema): error, sin llamar al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'owner-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await transferLeadOwnership('lead-ajeno', 'advisor-2')

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('sobre su propio lead: actúa normal, como cualquier asesor', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        rpcData: { opportunities_reassigned: 0 },
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await transferLeadOwnership('lead-1', 'advisor-2')

      expect(result).toEqual({
        ok: true,
        data: { opportunities_reassigned: 0 },
      })
    })
  })

  describe('grantLeadPortalAccess', () => {
    it('sin pertenencia sobre el lead: error, sin llamar al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await grantLeadPortalAccess('lead-ajeno', 'unaClaveOk1')

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('con pertenencia vigente: llama al RPC y devuelve el código', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        rpcData: 'IPV-23456',
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await grantLeadPortalAccess('lead-1', 'unaClaveOk1')

      expect(result).toEqual({ ok: true, portalCode: 'IPV-23456' })
      expect(supabase.rpc).toHaveBeenCalledWith('grant_lead_portal_access', {
        p_lead_id: 'lead-1',
        p_password: 'unaClaveOk1',
      })
    })

    it('la RPC rechaza (ej. clave corta): el mensaje se propaga tal cual', async () => {
      const supabase = fakeSupabase({ userId: 'advisor-1' })
      supabase.rpc = vi.fn().mockResolvedValue({
        data: null,
        error: {
          message: 'La clave del portal debe tener al menos 8 caracteres.',
        },
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await grantLeadPortalAccess('lead-1', 'corta')

      expect(result).toEqual({
        error: 'La clave del portal debe tener al menos 8 caracteres.',
      })
    })
  })

  describe('revokeLeadPortalAccess', () => {
    it('sin pertenencia sobre el lead: error, sin llamar al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await revokeLeadPortalAccess('lead-ajeno')

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('con pertenencia vigente: llama al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'advisor-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await revokeLeadPortalAccess('lead-1')

      expect(result).toEqual({ ok: true })
      expect(supabase.rpc).toHaveBeenCalledWith('revoke_lead_portal_access', {
        p_lead_id: 'lead-1',
      })
    })
  })
})
