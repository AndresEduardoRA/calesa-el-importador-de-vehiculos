import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/auth/lib/permissions', () => ({
  getEffectivePermissions: vi.fn(),
}))

import { createClient } from '@/lib/supabase/server'
import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import { canOpenVehicleLogistics } from './vehicle-link-access'

/**
 * El enlace a `/logistica/vehiculo/[id]` desde el drawer de una cotización sale por las CLAVES de
 * quien mira, como el resto de la sección desde H11: la de la sección (efectiva) y el vehículo a su
 * alcance (la base). Antes salía por rol (dueño y admin).
 */

const access = vi.fn()
function setup(keys: string[], accessResult: unknown) {
  vi.mocked(getEffectivePermissions).mockResolvedValue(
    new Set(keys) as Awaited<ReturnType<typeof getEffectivePermissions>>,
  )
  access.mockReset().mockResolvedValue({ data: accessResult, error: null })
  vi.mocked(createClient).mockResolvedValue({
    rpc: access,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
}

beforeEach(() => vi.clearAllMocks())

describe('canOpenVehicleLogistics', () => {
  it('con la clave de la sección y el vehículo a su alcance, abre (sea cual sea su rol)', async () => {
    setup(['logistics.section.read'], true)
    expect(await canOpenVehicleLogistics('v1')).toBe(true)
    expect(access).toHaveBeenCalledWith('can_access_vehicle_logistics', {
      p_vehicle_id: 'v1',
    })
  })

  it('sin la clave de la sección no abre, y ni pregunta por el vehículo', async () => {
    setup(['logistics.transport.write'], true)
    expect(await canOpenVehicleLogistics('v1')).toBe(false)
    expect(access).not.toHaveBeenCalled()
  })

  it('con la sección pero con el vehículo fuera de su alcance no abre (la página daría 404)', async () => {
    setup(['logistics.section.read'], false)
    expect(await canOpenVehicleLogistics('v1')).toBe(false)
  })

  it('una respuesta que no es un `true` claro es `false`: de menos, nunca un enlace roto', async () => {
    setup(['logistics.section.read'], null)
    expect(await canOpenVehicleLogistics('v1')).toBe(false)
  })
})
