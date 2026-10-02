import { beforeEach, describe, expect, it, vi } from 'vitest'

// La RPC simulada: cada test encola las respuestas de `my_effective_permissions`.
const rpc = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({ rpc })),
}))
vi.mock('@/lib/layout/perspective', () => ({
  getPerspective: vi.fn(async () => ({
    role: 'owner',
    realRole: 'owner',
    simulating: false,
    allowed: [],
  })),
}))

import { getEffectivePermissions } from './permissions'
import { READ_ERROR_PREFIX, SupabaseReadError } from '@/lib/supabase/read-retry'

const ok = (data: string[]) => ({ data, error: null, status: 200 })
const fail = (status: number, message = 'boom', code?: string) => ({
  data: null,
  error: { message, ...(code ? { code } : {}) },
  status,
})

let logged: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  rpc.mockReset()
  vi.restoreAllMocks()
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('getEffectivePermissions — la RPC falla', () => {
  it('502 y después éxito: devuelve los permisos y deja un solo registro', async () => {
    rpc
      .mockResolvedValueOnce(fail(502, '<html>Bad Gateway</html>'))
      .mockResolvedValueOnce(ok(['parts.project.read', 'leads.read']))

    const perms = await getEffectivePermissions()

    expect([...perms].sort()).toEqual(['leads.read', 'parts.project.read'])
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0]?.[0]).toBe(READ_ERROR_PREFIX)
    expect(logged.mock.calls[0]?.[1]).toBe('my_effective_permissions')
    expect(logged.mock.calls[0]?.[2]).toMatchObject({
      status: 502,
      attempt: 1,
      willRetry: true,
    })
  })

  it('error de red (status 0) también reintenta una vez', async () => {
    rpc
      .mockResolvedValueOnce(fail(0, 'TypeError: fetch failed'))
      .mockResolvedValueOnce(ok(['leads.read']))

    expect([...(await getEffectivePermissions())]).toEqual(['leads.read'])
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it.each([503, 504])('%i dos veces: lanza, no devuelve vacío', async (s) => {
    rpc.mockResolvedValue(fail(s))

    await expect(getEffectivePermissions()).rejects.toBeInstanceOf(
      SupabaseReadError,
    )
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(logged).toHaveBeenCalledTimes(2)
  })

  it('502 dos veces: lanza con el estado y la RPC en el error', async () => {
    rpc.mockResolvedValue(fail(502))

    await expect(getEffectivePermissions()).rejects.toMatchObject({
      name: 'SupabaseReadError',
      label: 'my_effective_permissions',
      status: 502,
    })
    expect(rpc).toHaveBeenCalledTimes(2)
  })

  it('error que no es 5xx ni de red: lanza sin reintentar', async () => {
    rpc.mockResolvedValue(fail(403, 'permission denied', '42501'))

    await expect(getEffectivePermissions()).rejects.toMatchObject({
      status: 403,
      code: '42501',
    })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('un 500 tampoco se reintenta: no es un fallo de pasarela', async () => {
    rpc.mockResolvedValue(fail(500, 'internal'))

    await expect(getEffectivePermissions()).rejects.toBeInstanceOf(
      SupabaseReadError,
    )
    expect(rpc).toHaveBeenCalledTimes(1)
  })
})

describe('getEffectivePermissions — la RPC responde bien', () => {
  it('conjunto vacío: vacío, sin registro ni reintento', async () => {
    rpc.mockResolvedValue(ok([]))

    const perms = await getEffectivePermissions()

    expect(perms.size).toBe(0)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(logged).not.toHaveBeenCalled()
  })

  it('sin perspectiva simulada no manda p_perspective_role', async () => {
    rpc.mockResolvedValue(ok(['leads.read']))

    await getEffectivePermissions()

    expect(rpc).toHaveBeenCalledWith('my_effective_permissions', {})
  })
})
