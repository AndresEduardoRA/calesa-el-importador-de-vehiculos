import { beforeEach, describe, expect, it, vi } from 'vitest'

// Mismo patrón que `leads/actions.test.ts`: mockea Supabase + el único
// helper de ámbito que consumen estas actions (`canWriteLead`, no
// `getOwnedLeadIds` — ver el comentario en ese archivo sobre por qué).
// Ninguna de estas cuatro actions tenía chequeo de acceso al lead antes de
// este cambio.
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
  addOpportunityFollowUp,
  changeOpportunityStage,
  linkVehicleToOpportunity,
  unlinkVehicleFromOpportunity,
} from './actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

function fakeSupabase(options: {
  userId?: string | null
  oppLeadId?: string | null
  oppLookupFails?: boolean
}): FakeSupabase {
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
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
    update: vi.fn().mockReturnValue({
      eq: () => Promise.resolve({ error: null }),
    }),
    insert: vi.fn().mockResolvedValue({ error: null }),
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

describe('oportunidades/actions/actions.ts — gate de escritura sobre el lead', () => {
  beforeEach(() => {
    vi.mocked(canWriteLead).mockReset()
  })

  // Igual que en leads/actions.test.ts: el gate solo mira `auth.getClaims()` +
  // `canWriteLead`, nunca el rol/perspectiva — "admin sin pertenencia" y
  // "admin simulando asesor" son el mismo caso desde acá.

  describe('changeOpportunityStage', () => {
    it('sin pertenencia sobre el lead de la oportunidad: error, sin llamar al RPC', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1', oppLeadId: 'lead-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await changeOpportunityStage('opp-1', 'stage-2', null)

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.rpc).not.toHaveBeenCalled()
    })

    it('con pertenencia vigente: sigue el flujo normal', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLeadId: 'lead-1',
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await changeOpportunityStage('opp-1', 'stage-2', null)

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

      const result = await changeOpportunityStage('opp-1', 'stage-2', null)

      expect(result).toEqual({ error: 'Oportunidad no encontrada' })
      expect(supabase.rpc).not.toHaveBeenCalled()
      expect(canWriteLead).not.toHaveBeenCalled()
    })
  })

  describe('linkVehicleToOpportunity', () => {
    it('sin pertenencia sobre el lead de la oportunidad: error, sin actualizar', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1', oppLeadId: 'lead-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await linkVehicleToOpportunity('opp-1', 'vehicle-1')

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
    })

    it('con pertenencia vigente: actualiza el vehículo vinculado', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLeadId: 'lead-1',
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const result = await linkVehicleToOpportunity('opp-1', 'vehicle-1')

      expect(result).toEqual({ ok: true })
    })

    it('oportunidad cuyo lead ya no existe: error', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLookupFails: true,
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const result = await linkVehicleToOpportunity('opp-1', 'vehicle-1')

      expect(result).toEqual({ error: 'Oportunidad no encontrada' })
    })
  })

  describe('unlinkVehicleFromOpportunity', () => {
    it('sin pertenencia sobre el lead de la oportunidad: error, sin actualizar', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1', oppLeadId: 'lead-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const result = await unlinkVehicleFromOpportunity('opp-1')

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
    })

    it('oportunidad cuyo lead ya no existe: error', async () => {
      const supabase = fakeSupabase({
        userId: 'advisor-1',
        oppLookupFails: true,
      })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const result = await unlinkVehicleFromOpportunity('opp-1')

      expect(result).toEqual({ error: 'Oportunidad no encontrada' })
    })
  })

  describe('addOpportunityFollowUp', () => {
    it('sin pertenencia sobre el lead: error, sin insertar el seguimiento', async () => {
      const supabase = fakeSupabase({ userId: 'admin-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(false)

      const formData = new FormData()
      formData.set('summary', 'nota')
      const result = await addOpportunityFollowUp('lead-1', formData)

      expect(result).toEqual({ error: 'Sin acceso a este lead' })
      expect(supabase.from).not.toHaveBeenCalledWith('follow_ups')
    })

    it('con pertenencia vigente: inserta el seguimiento', async () => {
      const supabase = fakeSupabase({ userId: 'advisor-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)
      vi.mocked(canWriteLead).mockResolvedValue(true)

      const formData = new FormData()
      formData.set('summary', 'nota')
      const result = await addOpportunityFollowUp('lead-1', formData)

      expect(result).toEqual({ ok: true })
    })
  })
})
