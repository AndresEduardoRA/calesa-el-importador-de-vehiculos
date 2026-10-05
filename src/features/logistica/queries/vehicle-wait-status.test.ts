import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { SupabaseReadError } from '@/lib/supabase/read-retry'
import { getVehicleWaitEntries } from './vehicle-wait-status'

/**
 * H10: el panel de esperas de la ficha del vehículo lee `vehicle_wait_status` —acotada al id de la
 * página— y lo redacta con `buildWaitEntries`. Un fallo de lectura NO es «sin esperas»: lanza.
 */

function fakeSupabase(
  result: { data: unknown; error: unknown; status: number }[],
) {
  const queue = [...result]
  const rpc = vi.fn(() => Promise.resolve(queue.shift() ?? queue[0]))
  return { client: { rpc }, rpc }
}

const ROW = {
  vehicle_id: 'v1',
  requirement_id: 'req-1',
  state_id: 's1',
  state_name: 'Chapería finalizada',
  wait_state_id: 'ps1',
  wait_state_name: 'Instalado',
  is_blocking: true,
  reached: 'pending',
  applies: true,
  reason: null,
  total: 2,
  arrived: 0,
  ended: 0,
  pending: 2,
  label: 'Repuestos en «Instalado» (llegaron 0 de 2)',
  closed_at: null,
  closed_by_name: null,
  stock_count: 0,
  event_at: null,
  event_by_name: null,
}

describe('getVehicleWaitEntries', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('llama a vehicle_wait_status con SÓLO el id de la página', async () => {
    const fake = fakeSupabase([{ data: [], error: null, status: 200 }])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await getVehicleWaitEntries('v1')

    expect(fake.rpc).toHaveBeenCalledTimes(1)
    expect(fake.rpc).toHaveBeenCalledWith('vehicle_wait_status', {
      p_vehicle_ids: ['v1'],
    })
  })

  it('devuelve las filas clasificadas y redactadas: lo que frena primero', async () => {
    const fake = fakeSupabase([
      {
        data: [
          {
            ...ROW,
            requirement_id: 'req-na',
            applies: false,
            reason: 'closed',
            label: null,
            total: 0,
            pending: 0,
          },
          ROW,
        ],
        error: null,
        status: 200,
      },
    ])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const entries = await getVehicleWaitEntries('v1')

    expect(entries.map((e) => [e.id, e.kind])).toEqual([
      ['req-1', 'blocks'],
      ['req-na', 'not-applicable'],
    ])
    expect(entries[0]?.detail).toBe(
      'Frena: Repuestos en «Instalado» (llegaron 0 de 2).',
    )
    expect(entries[1]?.detail).toBe(
      'No aplica: el proyecto de repuestos se cerró.',
    )
  })

  it('sin filas (fase final, papelera, sin acceso) devuelve vacío', async () => {
    const fake = fakeSupabase([{ data: [], error: null, status: 200 }])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)
    expect(await getVehicleWaitEntries('v1')).toEqual([])
  })

  it('un error de la base lanza: no se lee como «sin esperas»', async () => {
    const fake = fakeSupabase([
      {
        data: null,
        error: { message: 'permission denied', code: '42501' },
        status: 403,
      },
    ])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await expect(getVehicleWaitEntries('v1')).rejects.toBeInstanceOf(
      SupabaseReadError,
    )
    expect(fake.rpc).toHaveBeenCalledTimes(1)
  })

  it('una falla transitoria (503) se reintenta una vez y, si se recupera, devuelve las filas', async () => {
    const fake = fakeSupabase([
      { data: null, error: { message: 'bad gateway' }, status: 503 },
      { data: [ROW], error: null, status: 200 },
    ])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const entries = await getVehicleWaitEntries('v1')

    expect(fake.rpc).toHaveBeenCalledTimes(2)
    expect(entries.map((e) => e.kind)).toEqual(['blocks'])
  })
})
