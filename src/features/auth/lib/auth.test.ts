import { beforeEach, describe, expect, it, vi } from 'vitest'

const getUser = vi.fn()
const single = vi.fn()
const client = {
  auth: { getUser },
  from: () => ({ select: () => ({ eq: () => ({ single }) }) }),
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => client),
}))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { getCurrentProfile } from './auth'
import { SupabaseReadError } from '@/lib/supabase/read-retry'

const user = { data: { user: { id: 'u1' } }, error: null }
const profile = { id: 'u1', role: 'owner' }

beforeEach(() => {
  getUser.mockReset()
  single.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getCurrentProfile', () => {
  it('con sesión y perfil: devuelve el perfil', async () => {
    getUser.mockResolvedValue(user)
    single.mockResolvedValue({ data: profile, error: null, status: 200 })

    expect(await getCurrentProfile()).toEqual(profile)
  })

  it('sin sesión (4xx de auth): null, sin lanzar ni reintentar', async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'Auth session missing!', status: 400 },
    })

    expect(await getCurrentProfile()).toBeNull()
    expect(getUser).toHaveBeenCalledTimes(1)
    expect(single).not.toHaveBeenCalled()
  })

  it('sesión sin fila en profiles (PGRST116): null', async () => {
    getUser.mockResolvedValue(user)
    single.mockResolvedValue({
      data: null,
      error: { message: 'no rows', code: 'PGRST116' },
      status: 406,
    })

    expect(await getCurrentProfile()).toBeNull()
    expect(single).toHaveBeenCalledTimes(1)
  })

  it('502 en profiles y después éxito: devuelve el perfil', async () => {
    getUser.mockResolvedValue(user)
    single
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'x' },
        status: 502,
      })
      .mockResolvedValueOnce({ data: profile, error: null, status: 200 })

    expect(await getCurrentProfile()).toEqual(profile)
    expect(single).toHaveBeenCalledTimes(2)
  })

  it('502 dos veces en profiles: lanza, no es «sin sesión»', async () => {
    getUser.mockResolvedValue(user)
    single.mockResolvedValue({
      data: null,
      error: { message: 'x' },
      status: 502,
    })

    await expect(getCurrentProfile()).rejects.toBeInstanceOf(SupabaseReadError)
  })

  it('error de red en auth.getUser dos veces: lanza', async () => {
    getUser.mockResolvedValue({
      data: { user: null },
      error: { message: 'fetch failed', status: 0 },
    })

    await expect(getCurrentProfile()).rejects.toBeInstanceOf(SupabaseReadError)
    expect(getUser).toHaveBeenCalledTimes(2)
  })
})
