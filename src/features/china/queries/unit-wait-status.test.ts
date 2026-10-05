import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { SupabaseReadError } from '@/lib/supabase/read-retry'
import { getUnitWaitEntries } from './unit-wait-status'

/**
 * H10: el panel de esperas de la ficha de la unidad lee `china_unit_wait_status` —acotada al id de la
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
  unit_id: 'u1',
  requirement_id: 'req-1',
  state_id: 's1',
  state_name: 'Nacionalización',
  wait_state_id: 'ps1',
  wait_state_name: 'Instalado',
  is_blocking: true,
  reached: 'pending',
  applies: false,
  reason: 'closed',
  total: 0,
  arrived: 0,
  ended: 0,
  pending: 0,
  label: null,
  closed_at: '2026-10-05T14:30:00+00:00',
  closed_by_name: 'Ana Pérez',
  stock_count: 0,
  event_at: null,
  event_by_name: null,
}

describe('getUnitWaitEntries', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => vi.restoreAllMocks())

  it('llama a china_unit_wait_status con SÓLO el id de la página', async () => {
    const fake = fakeSupabase([{ data: [], error: null, status: 200 }])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await getUnitWaitEntries('u1')

    expect(fake.rpc).toHaveBeenCalledTimes(1)
    expect(fake.rpc).toHaveBeenCalledWith('china_unit_wait_status', {
      p_unit_ids: ['u1'],
    })
  })

  it('devuelve las filas clasificadas y redactadas', async () => {
    const fake = fakeSupabase([{ data: [ROW], error: null, status: 200 }])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const entries = await getUnitWaitEntries('u1')

    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({
      id: 'req-1',
      kind: 'not-applicable',
      title: 'Para entrar a «Nacionalización»',
    })
    expect(entries[0]?.detail).toContain(
      'No aplica: el proyecto de repuestos se cerró el',
    )
    expect(entries[0]?.detail).toContain('por Ana Pérez.')
  })

  it('sin filas (fase final o sin china.unit.read) devuelve vacío', async () => {
    const fake = fakeSupabase([{ data: [], error: null, status: 200 }])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)
    expect(await getUnitWaitEntries('u1')).toEqual([])
  })

  it('un error de la base lanza: no se lee como «sin esperas»', async () => {
    const fake = fakeSupabase([
      {
        data: null,
        error: { message: 'function does not exist', code: '42883' },
        status: 404,
      },
    ])
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    await expect(getUnitWaitEntries('u1')).rejects.toBeInstanceOf(
      SupabaseReadError,
    )
    expect(fake.rpc).toHaveBeenCalledTimes(1)
  })
})
