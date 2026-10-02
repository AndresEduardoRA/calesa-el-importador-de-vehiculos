import { beforeEach, describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ rpc })),
}))
// `roles.ts` importa `getCurrentProfile` (sólo lo usa `getDisplayRole`).
vi.mock('@/features/auth/lib/auth', () => ({ getCurrentProfile: vi.fn() }))

import { getRoleContext } from './roles'
import { SupabaseReadError } from '@/lib/supabase/read-retry'

const row = {
  role_key: 'owner',
  role_name: 'Dueño',
  role_color: null,
  sort_order: 0,
  is_system: true,
  is_assigned: true,
  is_primary: true,
  is_selectable: true,
}

beforeEach(() => {
  rpc.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getRoleContext', () => {
  it('502 y después éxito: devuelve los roles', async () => {
    rpc
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'x' },
        status: 502,
      })
      .mockResolvedValueOnce({ data: [row], error: null, status: 200 })

    const roles = await getRoleContext()

    expect(roles).toEqual([
      expect.objectContaining({ key: 'owner', isSelectable: true }),
    ])
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('502 dos veces: lanza', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'x' }, status: 502 })

    await expect(getRoleContext()).rejects.toBeInstanceOf(SupabaseReadError)
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('catálogo vacío con éxito: vacío, sin reintento', async () => {
    rpc.mockResolvedValue({ data: [], error: null, status: 200 })

    expect(await getRoleContext()).toEqual([])
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})
