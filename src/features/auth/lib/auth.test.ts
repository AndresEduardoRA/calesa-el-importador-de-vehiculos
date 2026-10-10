import { beforeEach, describe, expect, it, vi } from 'vitest'

const getClaims = vi.fn()
const single = vi.fn()
const eq = vi.fn(() => ({ single }))
const client = {
  auth: { getClaims },
  from: () => ({ select: () => ({ eq }) }),
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => client),
}))
vi.mock('next/navigation', () => ({ redirect: vi.fn() }))

import { getCurrentProfile } from './auth'
import { SupabaseReadError } from '@/lib/supabase/read-retry'

const user = { data: { claims: { sub: 'u1' } }, error: null }
const profile = { id: 'u1', role: 'owner' }

beforeEach(() => {
  getClaims.mockReset()
  single.mockReset()
  eq.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getCurrentProfile', () => {
  it('con sesión y perfil: devuelve el perfil', async () => {
    getClaims.mockResolvedValue(user)
    single.mockResolvedValue({ data: profile, error: null, status: 200 })

    expect(await getCurrentProfile()).toEqual(profile)
    expect(eq).toHaveBeenCalledWith('id', 'u1')
  })

  it('sin sesión (4xx de auth): null, sin lanzar ni reintentar', async () => {
    getClaims.mockResolvedValue({
      data: null,
      error: { message: 'Auth session missing!', status: 400 },
    })

    expect(await getCurrentProfile()).toBeNull()
    expect(getClaims).toHaveBeenCalledTimes(1)
    expect(single).not.toHaveBeenCalled()
  })

  it('sesión sin fila en profiles (PGRST116): null', async () => {
    getClaims.mockResolvedValue(user)
    single.mockResolvedValue({
      data: null,
      error: { message: 'no rows', code: 'PGRST116' },
      status: 406,
    })

    expect(await getCurrentProfile()).toBeNull()
    expect(single).toHaveBeenCalledTimes(1)
  })

  it('502 en profiles y después éxito: devuelve el perfil', async () => {
    getClaims.mockResolvedValue(user)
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
    getClaims.mockResolvedValue(user)
    single.mockResolvedValue({
      data: null,
      error: { message: 'x' },
      status: 502,
    })

    await expect(getCurrentProfile()).rejects.toBeInstanceOf(SupabaseReadError)
  })

  it('error de red en auth.getClaims dos veces: lanza', async () => {
    getClaims.mockResolvedValue({
      data: null,
      error: { message: 'fetch failed', status: 0 },
    })

    await expect(getCurrentProfile()).rejects.toBeInstanceOf(SupabaseReadError)
    expect(getClaims).toHaveBeenCalledTimes(2)
  })

  it('sin sesión (getClaims sin datos ni error): null, sin leer profiles', async () => {
    getClaims.mockResolvedValue({ data: null, error: null })

    expect(await getCurrentProfile()).toBeNull()
    expect(getClaims).toHaveBeenCalledTimes(1)
    expect(single).not.toHaveBeenCalled()
  })

  it('red caída al traer el JWKS y después éxito: reintenta una vez', async () => {
    getClaims
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'fetch failed', status: 0 },
      })
      .mockResolvedValueOnce(user)
    single.mockResolvedValue({ data: profile, error: null, status: 200 })

    expect(await getCurrentProfile()).toEqual(profile)
    expect(getClaims).toHaveBeenCalledTimes(2)
  })

  it('JWT vencido que auth-js deja escapar como Error: null, no revienta', async () => {
    getClaims.mockRejectedValue(new Error('JWT has expired'))

    expect(await getCurrentProfile()).toBeNull()
    expect(single).not.toHaveBeenCalled()
  })
})
