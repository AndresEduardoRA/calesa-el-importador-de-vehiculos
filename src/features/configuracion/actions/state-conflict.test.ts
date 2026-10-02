import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/configuracion/queries/state-config-permissions', () => ({
  denyUnlessCanConfigStates: vi.fn(() => Promise.resolve(null)),
  denyUnlessCanConfigPartStates: vi.fn(() => Promise.resolve(null)),
}))

import { createClient } from '@/lib/supabase/server'
import { reorderPartStates, updatePartState } from './part-state-actions'
import {
  reorderStates,
  setStateRoleRule,
  updateState,
} from './vehicle-state-actions'

/**
 * El conflicto de edición concurrente sale de la base como SQLSTATE PT409
 * (`20261002220000_conflict_sqlstate_pt409.sql`) y cada action que llama a una
 * RPC con bloqueo optimista lo marca con `conflict: true` para que la pantalla
 * ofrezca «Recargar». Las cinco llamadas del inventario, una por una: si una
 * action vuelve a devolver sólo `{ error }`, la pantalla deja de ofrecerlo.
 */

const MESSAGE =
  'La fase «Alfa» cambió en otra pestaña o por otra persona mientras la editabas. Recargá para ver el valor actual.'

function rpcFailing(code: string) {
  const rpc = vi.fn(() =>
    Promise.resolve({ error: { code, message: MESSAGE }, data: null }),
  )
  vi.mocked(createClient).mockResolvedValue({
    rpc,
  } as unknown as Awaited<ReturnType<typeof createClient>>)
  return rpc
}

const CASES = [
  {
    name: 'updateState → update_vehicle_state',
    rpc: 'update_vehicle_state',
    call: () => updateState('s1', { name: 'X' }, '2026-10-02T00:00:00Z'),
  },
  {
    name: 'reorderStates → reorder_vehicle_states',
    rpc: 'reorder_vehicle_states',
    call: () => reorderStates(['a', 'b'], '2026-10-02T00:00:00Z'),
  },
  {
    name: 'updatePartState → update_part_state',
    rpc: 'update_part_state',
    call: () => updatePartState('s1', { name: 'X' }, '2026-10-02T00:00:00Z'),
  },
  {
    name: 'reorderPartStates → reorder_part_states',
    rpc: 'reorder_part_states',
    call: () => reorderPartStates(['a', 'b'], '2026-10-02T00:00:00Z'),
  },
]

describe('las actions marcan el conflicto PT409', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each(CASES)(
    '$name: PT409 → conflict: true, mensaje intacto',
    async (c) => {
      const rpc = rpcFailing('PT409')
      const res = await c.call()
      expect(rpc).toHaveBeenCalledWith(c.rpc, expect.anything())
      expect(res).toEqual({ error: MESSAGE, conflict: true })
    },
  )

  it.each(CASES)('$name: cualquier otro error no es conflicto', async (c) => {
    for (const code of ['P0001', '42501', '23505', '40001']) {
      rpcFailing(code)
      expect(await c.call()).toEqual({ error: MESSAGE })
    }
  })

  it('setStateRoleRule: si la segunda RPC (update_vehicle_state) da PT409, el mensaje aclara qué quedó guardado y la marca viaja', async () => {
    const rpc = vi.fn((name: string) =>
      Promise.resolve(
        name === 'update_vehicle_state'
          ? { error: { code: 'PT409', message: MESSAGE }, data: null }
          : { error: null, data: null },
      ),
    )
    vi.mocked(createClient).mockResolvedValue({
      rpc,
    } as unknown as Awaited<ReturnType<typeof createClient>>)
    const res = await setStateRoleRule(
      's1',
      { allowedRoles: ['advisor'], roleIds: [] },
      '2026-10-02T00:00:00Z',
    )
    expect(res).toEqual({
      error: `Los roles adicionales se guardaron, pero «los asesores también pueden» no: ${MESSAGE}`,
      conflict: true,
    })
  })
})
