import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

import { createClient } from '@/lib/supabase/server'
import { getFlowConnectionsData } from './flujos-conexiones'

/**
 * `getFlowConnectionsData` (E3, C6): el otro extremo de las esperas de cada pestaña de
 * `/configuracion/flujos`. Un cliente falso devuelve filas por tabla y por forma de la consulta
 * (qué columna `wait_*` pide, o si es la de «Llegó el vehículo»), y registra qué se leyó.
 */

interface Query {
  table: string
  columns: string
  filters: [string, unknown][]
}

const STATE = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  name: id,
  is_active: true,
  is_final: false,
  sort_order: 10,
  ...over,
})

const ROWS = {
  part_states: [
    STATE('p1', { sort_order: 10 }),
    STATE('p2', { sort_order: 20 }),
  ],
  vehicle_states: [
    STATE('v1', { counts_as_parts_arrival: false }),
    STATE('v2', { counts_as_parts_arrival: true, sort_order: 20 }),
  ],
  china_unit_states: [
    STATE('c1', { counts_as_parts_arrival: true, sort_order: 30 }),
    STATE('c2', { counts_as_parts_arrival: false, is_active: false }),
  ],
  // Esperas de Repuestos hacia USA, hacia China, y «Llegó el vehículo».
  partWaitsUsa: [
    {
      id: 'wu',
      state_id: 'p2',
      is_blocking: true,
      wait_vehicle_state_id: 'v1',
    },
  ],
  partWaitsChina: [
    {
      id: 'wc',
      state_id: 'p1',
      is_blocking: false,
      wait_china_state_id: 'c1',
    },
  ],
  partArrivals: [{ id: 'f1', state_id: 'p2', is_blocking: true }],
  // Esperas de USA y de China hacia Repuestos.
  usaWaits: [
    { id: 'uw', state_id: 'v2', is_blocking: true, wait_part_state_id: 'p1' },
  ],
  chinaWaits: [
    { id: 'cw', state_id: 'c1', is_blocking: false, wait_part_state_id: 'p2' },
  ],
}

function pick(q: Query): unknown[] {
  switch (q.table) {
    case 'part_states':
      return ROWS.part_states
    case 'vehicle_states':
      return ROWS.vehicle_states
    case 'china_unit_states':
      return ROWS.china_unit_states
    case 'vehicle_state_requirements':
      return ROWS.usaWaits
    case 'china_unit_state_requirements':
      return ROWS.chinaWaits
    case 'part_state_requirements':
      if (q.columns.includes('wait_vehicle_state_id')) {
        return ROWS.partWaitsUsa
      }
      if (q.columns.includes('wait_china_state_id')) {
        return ROWS.partWaitsChina
      }
      return ROWS.partArrivals
    default:
      return []
  }
}

let queries: Query[] = []

function fakeSupabase() {
  queries = []
  return {
    from(table: string) {
      const q: Query = { table, columns: '', filters: [] }
      queries.push(q)
      const builder = {
        select(columns: string) {
          q.columns = columns
          return builder
        },
        eq(column: string, value: unknown) {
          q.filters.push([column, value])
          return builder
        },
        not(column: string, op: string, value: unknown) {
          q.filters.push([`${column} ${op}`, value])
          return builder
        },
        then(resolve: (r: { data: unknown[]; error: null }) => unknown) {
          return Promise.resolve({ data: pick(q), error: null }).then(resolve)
        },
      }
      return builder
    },
  }
}

const tablesRead = () => queries.map((q) => q.table).sort()

describe('getFlowConnectionsData', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase() as unknown as Awaited<ReturnType<typeof createClient>>,
    )
  })

  it('USA mira Repuestos: sus fases, las esperas de Repuestos hacia USA y «Llegó el vehículo»', async () => {
    const data = await getFlowConnectionsData('usa')
    expect(data.otherKind).toBe('parts')
    expect(data.otherStates.map((s) => s.id)).toEqual(['p1', 'p2'])
    // Repuestos no tiene fase de llegada ni declara un flujo propio (es el `otherKind`).
    expect(data.otherStates.every((s) => !s.countsAsArrival && !s.flow)).toBe(
      true,
    )
    expect(data.incomingWaits).toEqual([
      { id: 'wu', stateId: 'p2', isBlocking: true, waitStateId: 'v1' },
      { id: 'f1', stateId: 'p2', isBlocking: true, waitStateId: null },
    ])
    // Y las esperas son las de la columna de USA, no las de China.
    const waitsQuery = queries.find((q) =>
      q.columns.includes('wait_vehicle_state_id'),
    )
    expect(waitsQuery?.filters).toEqual([
      ['kind', 'wait'],
      ['wait_vehicle_state_id is', null],
    ])
    expect(queries.some((q) => q.columns.includes('wait_china_state_id'))).toBe(
      false,
    )
  })

  it('China mira Repuestos igual (C6): las esperas de Repuestos hacia China y «Llegó el vehículo»', async () => {
    const data = await getFlowConnectionsData('china')
    expect(data.otherKind).toBe('parts')
    expect(data.otherStates.map((s) => s.id)).toEqual(['p1', 'p2'])
    expect(data.incomingWaits).toEqual([
      { id: 'wc', stateId: 'p1', isBlocking: false, waitStateId: 'c1' },
      { id: 'f1', stateId: 'p2', isBlocking: true, waitStateId: null },
    ])
    const waitsQuery = queries.find((q) =>
      q.columns.includes('wait_china_state_id'),
    )
    expect(waitsQuery?.filters).toEqual([
      ['kind', 'wait'],
      ['wait_china_state_id is', null],
    ])
    expect(
      queries.some((q) => q.columns.includes('wait_vehicle_state_id')),
    ).toBe(false)
    // La fila «Llegó el vehículo» es el dato `project.vehicle_arrived` de Repuestos.
    const arrivals = queries.find(
      (q) =>
        q.table === 'part_state_requirements' &&
        q.filters.some(([c]) => c === 'field_key'),
    )
    expect(arrivals?.filters).toEqual([
      ['kind', 'field'],
      ['field_key', 'project.vehicle_arrived'],
    ])
  })

  it('Repuestos mira DOS flujos (C6): las fases de USA y de China marcadas con el suyo, y las esperas entrantes de las dos tablas', async () => {
    const data = await getFlowConnectionsData('parts')
    // `otherKind` es el que se da por bueno cuando algo no declara el suyo.
    expect(data.otherKind).toBe('usa')
    expect(
      data.otherStates.map((s) => [
        s.id,
        s.flow,
        s.countsAsArrival,
        s.isActive,
      ]),
    ).toEqual([
      ['v1', 'usa', false, true],
      ['v2', 'usa', true, true],
      ['c1', 'china', true, true],
      ['c2', 'china', false, false],
    ])
    expect(data.incomingWaits).toEqual([
      {
        id: 'uw',
        stateId: 'v2',
        isBlocking: true,
        waitStateId: 'p1',
        flow: 'usa',
      },
      {
        id: 'cw',
        stateId: 'c1',
        isBlocking: false,
        waitStateId: 'p2',
        flow: 'china',
      },
    ])
    expect(tablesRead()).toEqual([
      'china_unit_state_requirements',
      'china_unit_states',
      'vehicle_state_requirements',
      'vehicle_states',
    ])
  })

  it('las fases del otro extremo conservan nombre, orden y banderas', async () => {
    const data = await getFlowConnectionsData('parts')
    expect(data.otherStates.find((s) => s.id === 'c1')).toEqual({
      id: 'c1',
      name: 'c1',
      isActive: true,
      isFinal: false,
      sortOrder: 30,
      countsAsArrival: true,
      flow: 'china',
    })
  })
})
