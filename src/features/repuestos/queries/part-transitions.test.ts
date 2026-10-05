import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getPartTransitionsFrom } from './part-transitions'

/**
 * El grafo de repuestos para «Marcar llegó»: sólo `part_state_transitions`, acotado con `.in()` a
 * las fases en las que están los repuestos de la página (no trae el grafo entero), y un fallo no
 * se disfraza de «sin transiciones».
 */

function fakeSupabase(result: {
  data: unknown
  error: unknown
  status?: number
}) {
  const inFn = vi.fn(() => Promise.resolve({ status: 200, ...result }))
  const select = vi.fn(() => ({ in: inFn }))
  const from = vi.fn(() => ({ select }))
  return { client: { from }, from, select, inFn }
}

describe('getPartTransitionsFrom', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('lee part_state_transitions acotado a las fases dadas (sin repetidas) y lo devuelve en camelCase', async () => {
    const fake = fakeSupabase({
      data: [
        { from_state_id: 's1', to_state_id: 's2' },
        { from_state_id: 's2', to_state_id: 's3' },
      ],
      error: null,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)

    const out = await getPartTransitionsFrom(['s1', 's2', 's1'])

    expect(fake.from).toHaveBeenCalledWith('part_state_transitions')
    expect(fake.select).toHaveBeenCalledWith('from_state_id, to_state_id')
    expect(fake.inFn).toHaveBeenCalledWith('from_state_id', ['s1', 's2'])
    expect(out).toEqual([
      { fromStateId: 's1', toStateId: 's2' },
      { fromStateId: 's2', toStateId: 's3' },
    ])
  })

  it('sin fases de origen no consulta nada', async () => {
    const out = await getPartTransitionsFrom([])
    expect(out).toEqual([])
    expect(createClient).not.toHaveBeenCalled()
  })

  it('un error de lectura lanza: no es «el flujo no deja ir a ningún lado»', async () => {
    const fake = fakeSupabase({
      data: null,
      error: { message: 'permission denied', code: '42501' },
      status: 403,
    })
    vi.mocked(createClient).mockResolvedValue(fake.client as never)
    await expect(getPartTransitionsFrom(['s1'])).rejects.toThrow()
  })
})
