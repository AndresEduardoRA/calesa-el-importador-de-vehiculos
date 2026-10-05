import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChinaState, ChinaTransition } from '../types'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('./china-flow', () => ({
  getChinaStates: vi.fn(),
  getChinaTransitions: vi.fn(),
}))
vi.mock('./china-units', () => ({
  readNames: vi.fn(() =>
    Promise.resolve({ carriers: new Map(), ports: new Map() }),
  ),
  readOrdinals: vi.fn(() => Promise.resolve(new Map())),
}))

import { createClient } from '@/lib/supabase/server'
import { getChinaStates, getChinaTransitions } from './china-flow'
import { getChinaContainersData } from './china-containers'

/**
 * H9 (docs/auditoria-coherencia.md): la hoja de contenedores anticipa el rechazo de
 * `set_china_container_transport` leyendo la CONFIGURACIÓN —el nombre y la marca
 * `allows_container_assignment` de la fase de cada unidad— y SIN abrir una consulta de más: las fases
 * salen de `getChinaStates()` (que ya se pedía) y la fase de cada unidad, de la lectura de unidades
 * de los contenedores de la página que ya existía. Un cliente falso mínimo alcanza: lo que importa
 * es qué se pide y qué se arma.
 */

function state(
  id: string,
  name: string,
  over: Partial<ChinaState> = {},
): ChinaState {
  return {
    id,
    name,
    color: '#888888',
    isInitial: false,
    isFinal: false,
    isActive: true,
    sortOrder: 0,
    allowsContainerAssignment: true,
    ...over,
  }
}

const PAGADO = state('s-pag', 'Pagado', {
  isInitial: true,
  allowsContainerAssignment: false,
})
const EMBARCADO = state('s-emb', 'Embarcado')
const ENTREGADO = state('s-ent', 'Entregado', {
  isFinal: true,
  allowsContainerAssignment: false,
})

const U1 = '11111111-1111-4111-8111-111111111111'
const U2 = '22222222-2222-4222-8222-222222222222'
const U3 = '33333333-3333-4333-8333-333333333333'
const S_PAG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const S_EMB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

function unitRow(
  id: string,
  stateId: string,
  container: string,
  over: { model?: string; vin?: string | null } = {},
) {
  return {
    id,
    quote_id: null,
    model_label: over.model ?? `Modelo ${id.slice(0, 2)}`,
    vin: over.vin ?? null,
    client_name: 'Ana Pérez',
    current_state_id: stateId,
    china_unit_transport: {
      carrier_company_id: null,
      origin_port_id: null,
      destination_port_id: null,
      container_number: container,
      booking_reference: null,
      departed_at: null,
      eta: null,
      notes: null,
    },
  }
}

function group(container: string, over: Record<string, unknown> = {}) {
  return {
    container,
    numbers: [container],
    unit_count: 1,
    editable_count: 1,
    first_departed: null,
    last_departed: null,
    first_eta: null,
    last_eta: null,
    last_updated_at: '2026-10-04T18:22:45.123456+00:00',
    part_count: null,
    total_count: 1,
    ...over,
  }
}

function fakeSupabase(groups: unknown[], units: unknown[]) {
  const unitSelects: string[] = []
  const tables: string[] = []
  const rpc = vi.fn(() => Promise.resolve({ data: groups, error: null }))
  const from = vi.fn((table: string) => {
    tables.push(table)
    return {
      select: (columns: string) => {
        unitSelects.push(columns)
        const builder = {
          filter: () => builder,
          order: () => builder,
          limit: () => builder,
          returns: () => Promise.resolve({ data: units, error: null }),
        }
        return builder
      },
    }
  })
  return { client: { rpc, from }, tables, unitSelects }
}

function setup(
  states: ChinaState[],
  transitions: ChinaTransition[],
  groups: unknown[],
  units: unknown[],
) {
  const fake = fakeSupabase(groups, units)
  vi.mocked(createClient).mockResolvedValue(fake.client as never)
  vi.mocked(getChinaStates).mockResolvedValue(states)
  vi.mocked(getChinaTransitions).mockResolvedValue(transitions)
  return fake
}

describe('getChinaContainersData — H9', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset()
    vi.mocked(getChinaStates).mockReset()
    vi.mocked(getChinaTransitions).mockReset()
  })

  it('arma por contenedor las unidades EN CURSO que están en una fase sin asignación de contenedor, con su fase', async () => {
    setup(
      [PAGADO, EMBARCADO, ENTREGADO],
      [],
      [group('MSKU100'), group('MSKU200')],
      [
        unitRow(U1, 's-pag', 'MSKU100', { model: 'BYD Han', vin: 'LGX0001' }),
        unitRow(U2, 's-emb', 'MSKU100'),
        unitRow(U3, 's-emb', 'MSKU200'),
      ],
    )

    const data = await getChinaContainersData({}, 1)

    const byContainer = new Map(data.groups.map((g) => [g.container, g]))
    expect(byContainer.get('MSKU100')?.lockedUnits).toEqual([
      { id: U1, modelLabel: 'BYD Han', vin: 'LGX0001', phaseName: 'Pagado' },
    ])
    expect(byContainer.get('MSKU200')?.lockedUnits).toEqual([])
  })

  it('cuenta también la unidad trabada que el filtro de fase esconde: sale de todas las unidades del contenedor', async () => {
    // El filtro (`?fase=`, un UUID) mira sólo «Embarcado»; la unidad en «Pagado» no se muestra pero
    // la edición del contenedor entero la escribe.
    const pagado = { ...PAGADO, id: S_PAG }
    const embarcado = { ...EMBARCADO, id: S_EMB }
    setup(
      [pagado, embarcado],
      [],
      [group('MSKU100', { editable_count: 2 })],
      [unitRow(U1, S_PAG, 'MSKU100'), unitRow(U2, S_EMB, 'MSKU100')],
    )

    const data = await getChinaContainersData({ fase: S_EMB }, 1)

    expect(data.groups[0]?.units.map((u) => u.id)).toEqual([U2])
    expect(data.groups[0]?.lockedUnits.map((u) => u.id)).toEqual([U1])
  })

  it('una unidad en fase FINAL no traba aunque su fase tenga la marca apagada', async () => {
    setup(
      [PAGADO, EMBARCADO, ENTREGADO],
      [],
      [group('MSKU100')],
      [unitRow(U1, 's-ent', 'MSKU100'), unitRow(U2, 's-emb', 'MSKU100')],
    )

    const data = await getChinaContainersData({ terminados: '1' }, 1)

    expect(data.groups[0]?.lockedUnits).toEqual([])
  })

  it('agrupa por el número normalizado: mayúsculas y espacios de los costados no parten el contenedor', async () => {
    setup(
      [PAGADO, EMBARCADO],
      [],
      [group('MSKU100')],
      [unitRow(U1, 's-pag', ' msku100 '), unitRow(U2, 's-emb', 'MSKU100')],
    )

    const data = await getChinaContainersData({}, 1)

    expect(data.groups[0]?.lockedUnits.map((u) => u.id)).toEqual([U1])
  })

  it('lleva el grafo de transiciones que lee getChinaTransitions() para «Marcar llegó»', async () => {
    const transitions = [{ fromStateId: 's-pag', toStateId: 's-emb' }]
    setup(
      [PAGADO, EMBARCADO],
      transitions,
      [group('MSKU100')],
      [unitRow(U1, 's-pag', 'MSKU100')],
    )

    const data = await getChinaContainersData({}, 1)

    expect(data.transitions).toEqual(transitions)
    expect(getChinaTransitions).toHaveBeenCalledTimes(1)
  })

  it('no abre ninguna consulta de más: una lectura de unidades (acotada a los contenedores) y la RPC de la hoja', async () => {
    const fake = setup(
      [PAGADO, EMBARCADO],
      [],
      [group('MSKU100')],
      [unitRow(U1, 's-pag', 'MSKU100')],
    )

    await getChinaContainersData({}, 1)

    expect(fake.client.rpc).toHaveBeenCalledTimes(1)
    expect(fake.tables).toEqual(['china_units'])
    // La fase de cada unidad ya venía en la lectura: sin columnas nuevas.
    expect(fake.unitSelects[0]).toContain('current_state_id')
  })

  it('sin contenedores no queda nada trabado y el grafo va vacío (no se lee)', async () => {
    setup([PAGADO], [{ fromStateId: 'a', toStateId: 'b' }], [], [])

    const data = await getChinaContainersData({}, 1)

    expect(data.groups).toEqual([])
    expect(data.transitions).toEqual([])
  })
})
