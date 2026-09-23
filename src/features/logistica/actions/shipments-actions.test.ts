import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import {
  type createClient,
  createClient as mockedCreateClient,
} from '@/lib/supabase/server'
import {
  createShipment,
  deleteShipments,
  markShipmentArrived,
  updateShipment,
} from './shipments-actions'

type FakeSupabase = Awaited<ReturnType<typeof createClient>>

function fakeSupabase(options: { userId?: string | null } = {}) {
  const insert = vi.fn().mockResolvedValue({ error: null })
  const update = vi.fn().mockReturnValue({
    eq: () => Promise.resolve({ error: null }),
  })
  const from = vi.fn().mockReturnValue({ insert, update })
  const supabase = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: options.userId != null ? { id: options.userId } : null },
      }),
    },
    from,
  } as unknown as FakeSupabase
  return { supabase, insert, update }
}

function formDataWith(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [key, value] of Object.entries(fields)) {
    fd.set(key, value)
  }
  return fd
}

describe('shipments-actions — anclaje de departure_at/eta/arrived_at a medianoche de Bolivia', () => {
  beforeEach(() => {
    vi.useRealTimers()
  })

  describe('createShipment / updateShipment', () => {
    it('ancla las tres fechas a medianoche de Bolivia, no a la fecha cruda del form', async () => {
      const { supabase, insert } = fakeSupabase({ userId: 'user-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const formData = formDataWith({
        status: 'in_transit',
        departure_at: '2026-03-01',
        eta: '2026-03-15',
        arrived_at: '2026-03-20',
      })

      const result = await createShipment(formData)

      expect(result).toEqual({ ok: true })
      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({
          departure_at: '2026-03-01T04:00:00.000Z',
          eta: '2026-03-15T04:00:00.000Z',
          arrived_at: '2026-03-20T04:00:00.000Z',
        }),
      )
    })

    it('un campo de fecha vacío se guarda como null, no como string vacío ni fecha inválida', async () => {
      const { supabase, insert } = fakeSupabase({ userId: 'user-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const formData = formDataWith({ status: 'planned', eta: '' })

      await createShipment(formData)

      expect(insert).toHaveBeenCalledWith(
        expect.objectContaining({
          departure_at: null,
          eta: null,
          arrived_at: null,
        }),
      )
    })

    it('updateShipment ancla igual que createShipment', async () => {
      const { supabase, update } = fakeSupabase({ userId: 'user-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const formData = formDataWith({
        status: 'closed',
        departure_at: '2026-12-31',
      })

      const result = await updateShipment('shipment-1', formData)

      expect(result).toEqual({ ok: true })
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ departure_at: '2026-12-31T04:00:00.000Z' }),
      )
    })

    it('guardar el mismo valor dos veces produce el mismo instante (no se corre al re-guardar)', async () => {
      const { supabase, insert } = fakeSupabase({ userId: 'user-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const formData = formDataWith({ status: 'planned', eta: '2026-03-01' })

      await createShipment(formData)
      await createShipment(formData)

      const [firstCall, secondCall] = insert.mock.calls
      expect(secondCall?.[0].eta).toBe(firstCall?.[0].eta)
    })
  })

  describe('markShipmentArrived', () => {
    it('escribe medianoche de Bolivia de "hoy", no boliviaToday() crudo', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-06-15T10:00:00Z'))

      const { supabase, update } = fakeSupabase({ userId: 'user-1' })
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const result = await markShipmentArrived('shipment-1')

      expect(result).toEqual({ ok: true })
      expect(update).toHaveBeenCalledWith({
        arrived_at: '2026-06-15T04:00:00.000Z',
        status: 'arrived',
      })
    })
  })

  describe('deleteShipments', () => {
    it('borra en lote, deduplica ids y devuelve cuántos desaparecieron', async () => {
      const select = vi.fn().mockResolvedValue({
        data: [{ id: 'shipment-1' }, { id: 'shipment-2' }],
        error: null,
      })
      const byIds = vi.fn().mockReturnValue({ select })
      const remove = vi.fn().mockReturnValue({ in: byIds })
      const supabase = {
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: { user: { id: 'user-1' } },
          }),
        },
        from: vi.fn().mockReturnValue({ delete: remove }),
      } as unknown as FakeSupabase
      vi.mocked(mockedCreateClient).mockResolvedValue(supabase)

      const result = await deleteShipments([
        'shipment-1',
        'shipment-1',
        'shipment-2',
      ])

      expect(byIds).toHaveBeenCalledWith('id', ['shipment-1', 'shipment-2'])
      expect(result).toEqual({ ok: true, deletedCount: 2 })
    })
  })
})
