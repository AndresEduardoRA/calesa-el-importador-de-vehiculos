import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('./part-states', () => ({ getPartStates: vi.fn() }))
vi.mock('./part-transitions', () => ({ getPartTransitionsFrom: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getContainersData } from './containers'
import { getPartStates } from './part-states'
import { getPartTransitionsFrom } from './part-transitions'

/**
 * `/repuestos/contenedores` trae, además de la página de contenedores, lo que el grafo del flujo
 * deja hacer desde las fases en las que están sus repuestos: «Marcar llegó» ofrece sólo esos
 * destinos (docs/auditoria-coherencia.md, §1.b). La lectura va acotada a esas fases.
 */

const state = (id: string, isFinal = false) => ({
  id,
  name: id.toUpperCase(),
  color: '#888',
  isActive: true,
  isFinal,
  isInitial: false,
  allowsContainerAssignment: true,
})

function fakeSupabase(items: unknown[]) {
  const rpc = vi.fn(() =>
    Promise.resolve({
      data: [
        {
          container: 'MSKU1',
          numbers: ['MSKU1'],
          first_departed: null,
          last_departed: null,
          first_eta: null,
          last_eta: null,
          total_count: 1,
        },
      ],
      error: null,
    }),
  )
  const builder = {
    select: () => builder,
    filter: () => builder,
    in: () => builder,
    order: () => builder,
    limit: () => builder,
    returns: () => Promise.resolve({ data: items, error: null }),
  }
  return { rpc, from: vi.fn(() => builder) }
}

const rowIn = (id: string, stateId: string) => ({
  id,
  description: `Repuesto ${id}`,
  current_state_id: stateId,
  surplus_at: null,
  project_id: 'p1',
  part_item_transport: {
    container_number: 'MSKU1',
    departed_at: null,
    eta: null,
  },
  part_projects: {
    kind: 'vehicle',
    vehicle_label: 'Hilux',
    client_name: 'Ana',
  },
})

describe('getContainersData: el grafo para «Marcar llegó»', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
    vi.mocked(getPartStates).mockReset()
    vi.mocked(getPartTransitionsFrom).mockReset()
    vi.mocked(getPartStates).mockResolvedValue([
      state('s1'),
      state('s2'),
      state('s3', true),
    ])
  })

  it('pide las transiciones sólo de las fases en las que están los repuestos de la página y las devuelve', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase([
        rowIn('i1', 's1'),
        rowIn('i2', 's1'),
        rowIn('i3', 's2'),
      ]) as never,
    )
    const graph = [
      { fromStateId: 's1', toStateId: 's2' },
      { fromStateId: 's2', toStateId: 's3' },
    ]
    vi.mocked(getPartTransitionsFrom).mockResolvedValue(graph)

    const data = await getContainersData({}, 1)

    expect(getPartTransitionsFrom).toHaveBeenCalledTimes(1)
    const asked = vi.mocked(getPartTransitionsFrom).mock.calls[0]![0]
    expect([...new Set(asked)].sort()).toEqual(['s1', 's2'])
    expect(data.transitions).toEqual(graph)
    expect(data.groups[0]?.items.map((i) => i.id)).toEqual(['i1', 'i2', 'i3'])
  })

  it('una página sin contenedores no consulta el grafo y trae la lista vacía', async () => {
    const fake = fakeSupabase([])
    fake.rpc.mockResolvedValue({ data: [], error: null })
    vi.mocked(createClient).mockResolvedValue(fake as never)

    const data = await getContainersData({}, 1)

    expect(data.groups).toEqual([])
    expect(data.transitions).toEqual([])
    expect(getPartTransitionsFrom).not.toHaveBeenCalled()
  })
})
