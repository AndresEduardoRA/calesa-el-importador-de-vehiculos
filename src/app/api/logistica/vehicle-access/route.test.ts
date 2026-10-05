import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/features/auth/lib/auth', () => ({ getCurrentProfile: vi.fn() }))
vi.mock('@/features/logistica/queries/vehicle-link-access', () => ({
  canOpenVehicleLogistics: vi.fn(),
}))

import { getCurrentProfile } from '@/features/auth/lib/auth'
import { canOpenVehicleLogistics } from '@/features/logistica/queries/vehicle-link-access'
import { GET } from './route'

const ID = '9c2d7a10-3b4e-4f6a-8a15-2e7d1c0b9f33'
const req = (id?: string) =>
  new NextRequest(
    `http://localhost/api/logistica/vehicle-access${id ? `?id=${id}` : ''}`,
  )
const profile = (over: object = {}) =>
  vi.mocked(getCurrentProfile).mockResolvedValue({
    id: 'u1',
    is_blocked: false,
    ...over,
  } as Awaited<ReturnType<typeof getCurrentProfile>>)

beforeEach(() => vi.clearAllMocks())

describe('GET /api/logistica/vehicle-access', () => {
  it('devuelve el booleano de canOpenVehicleLogistics', async () => {
    profile()
    vi.mocked(canOpenVehicleLogistics).mockResolvedValue(true)
    const res = await GET(req(ID))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ canOpen: true })
    expect(canOpenVehicleLogistics).toHaveBeenCalledWith(ID)

    vi.mocked(canOpenVehicleLogistics).mockResolvedValue(false)
    expect(await (await GET(req(ID))).json()).toEqual({ canOpen: false })
  })

  it('sin sesión 401, bloqueado 403, y un id que no es uuid 400 sin consultar nada', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue(null)
    expect((await GET(req(ID))).status).toBe(401)
    profile({ is_blocked: true })
    expect((await GET(req(ID))).status).toBe(403)
    profile()
    expect((await GET(req('no-es-un-uuid'))).status).toBe(400)
    expect((await GET(req())).status).toBe(400)
    expect(canOpenVehicleLogistics).not.toHaveBeenCalled()
  })
})
