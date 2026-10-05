import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
// `cache()` de React sólo existe en el entorno de servidor de Next: acá es la identidad.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}))

import { createClient } from '@/lib/supabase/server'
import { getPartStates } from './part-states'

/**
 * H9: la marca «Se puede asignar contenedor» llega con la fase, en la MISMA consulta que ya traía
 * las fases (ninguna lectura de más): la hoja, el drawer y el interruptor la leen de ahí.
 */
describe('getPartStates', () => {
  beforeEach(() => vi.mocked(createClient).mockReset())

  it('pide allows_container_assignment junto con el resto de la fase y la devuelve', async () => {
    const select = vi.fn(() => {
      const builder = {
        order: () => builder,
        then: (resolve: (v: unknown) => unknown) =>
          resolve({
            status: 200,
            error: null,
            data: [
              {
                id: 's1',
                name: 'Comprando',
                color: '#111',
                is_active: true,
                is_final: false,
                is_initial: true,
                allows_container_assignment: true,
              },
              {
                id: 's2',
                name: 'En puerto',
                color: '#222',
                is_active: true,
                is_final: false,
                is_initial: false,
                allows_container_assignment: false,
              },
            ],
          }),
      }
      return builder
    })
    const from = vi.fn(() => ({ select }))
    vi.mocked(createClient).mockResolvedValue({ from } as never)

    const states = await getPartStates()

    expect(from).toHaveBeenCalledTimes(1)
    expect(from).toHaveBeenCalledWith('part_states')
    expect(select).toHaveBeenCalledWith(
      expect.stringContaining('allows_container_assignment'),
    )
    expect(states.map((s) => [s.name, s.allowsContainerAssignment])).toEqual([
      ['Comprando', true],
      ['En puerto', false],
    ])
  })
})
