import { describe, expect, it } from 'vitest'
import {
  computeEdgePath,
  computeLayers,
  computeNodePositions,
} from '@/features/configuracion/lib/flow-layout'
import type { VehicleState, VehicleStateTransition } from '@/types/database'

function makeState(
  overrides: Partial<VehicleState> & { id: string },
): VehicleState {
  return {
    name: overrides.id,
    color: '#6b7280',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: false,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...overrides,
  }
}

function makeTransition(
  from: string,
  to: string,
  overrides: Partial<VehicleStateTransition> = {},
): VehicleStateTransition {
  return {
    id: `${from}->${to}`,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    ...overrides,
  }
}

describe('computeLayers', () => {
  it('sin estados devuelve capas vacías', () => {
    const result = computeLayers([], [])
    expect(result.layerOf.size).toBe(0)
    expect(result.unreachable.size).toBe(0)
    expect(result.bands).toEqual([])
  })

  it('un solo estado inicial sin transiciones va en Paso 1', () => {
    const a = makeState({ id: 'a', is_initial: true, sort_order: 0 })
    const result = computeLayers([a], [])
    expect(result.layerOf.get('a')).toBe(0)
    expect(result.unreachable.size).toBe(0)
    expect(result.bands).toEqual([{ label: 'Paso 1', layer: 0 }])
  })

  it('una cadena lineal asigna capas crecientes', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'c', sort_order: 2 }),
      makeState({ id: 'd', sort_order: 3 }),
    ]
    const transitions = [
      makeTransition('a', 'b'),
      makeTransition('b', 'c'),
      makeTransition('c', 'd'),
    ]
    const result = computeLayers(states, transitions)
    expect(result.layerOf.get('a')).toBe(0)
    expect(result.layerOf.get('b')).toBe(1)
    expect(result.layerOf.get('c')).toBe(2)
    expect(result.layerOf.get('d')).toBe(3)
    expect(result.bands.map((b) => b.label)).toEqual([
      'Paso 1',
      'Paso 2',
      'Paso 3',
      'Paso 4',
    ])
  })

  it('un diamante que converge toma la capa del camino más largo', () => {
    // a -> b -> d (camino corto)
    // a -> c1 -> c2 -> d (camino largo)
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'c1', sort_order: 2 }),
      makeState({ id: 'c2', sort_order: 3 }),
      makeState({ id: 'd', sort_order: 4 }),
    ]
    const transitions = [
      makeTransition('a', 'b'),
      makeTransition('a', 'c1'),
      makeTransition('c1', 'c2'),
      makeTransition('b', 'd'),
      makeTransition('c2', 'd'),
    ]
    const result = computeLayers(states, transitions)
    expect(result.layerOf.get('b')).toBe(1)
    expect(result.layerOf.get('c2')).toBe(2)
    expect(result.layerOf.get('d')).toBe(3)
  })

  it('un ciclo no cuelga el algoritmo y produce capas finitas', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'c', sort_order: 2 }),
    ]
    const transitions = [
      makeTransition('a', 'b'),
      makeTransition('b', 'c'),
      makeTransition('c', 'b'),
    ]
    const result = computeLayers(states, transitions)
    expect(result.layerOf.get('a')).toBe(0)
    expect(Number.isFinite(result.layerOf.get('b'))).toBe(true)
    expect(Number.isFinite(result.layerOf.get('c'))).toBe(true)
    expect(result.layerOf.get('b')!).toBeGreaterThanOrEqual(1)
    expect(result.layerOf.get('c')!).toBeGreaterThanOrEqual(1)
  })

  it('un estado aislado y no inicial va a Sin conexión', () => {
    const a = makeState({ id: 'a', is_initial: true, sort_order: 0 })
    const x = makeState({ id: 'x', sort_order: 1 })
    const result = computeLayers([a, x], [])
    expect(result.unreachable.has('x')).toBe(true)
    expect(result.bands.at(-1)).toEqual({ label: 'Sin conexión', layer: null })
  })

  it('un estado aislado e inicial queda en Paso 1, no en Sin conexión', () => {
    const a = makeState({ id: 'a', is_initial: true, sort_order: 0 })
    const result = computeLayers([a], [])
    expect(result.unreachable.has('a')).toBe(false)
    expect(result.layerOf.get('a')).toBe(0)
  })

  it('múltiples estados iniciales generan sus propias capas 0', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'z', is_initial: true, sort_order: 1 }),
      makeState({ id: 'b', sort_order: 2 }),
      makeState({ id: 'y', sort_order: 3 }),
    ]
    const transitions = [makeTransition('a', 'b'), makeTransition('z', 'y')]
    const result = computeLayers(states, transitions)
    expect(result.layerOf.get('a')).toBe(0)
    expect(result.layerOf.get('z')).toBe(0)
    expect(result.layerOf.get('b')).toBe(1)
    expect(result.layerOf.get('y')).toBe(1)
  })

  it('estados conectados entre sí pero sin camino desde un inicial van a Sin conexión', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'x', sort_order: 1 }),
      makeState({ id: 'y', sort_order: 2 }),
    ]
    const transitions = [makeTransition('x', 'y')]
    const result = computeLayers(states, transitions)
    expect(result.unreachable.has('x')).toBe(true)
    expect(result.unreachable.has('y')).toBe(true)
    expect(result.layerOf.has('x')).toBe(false)
    expect(result.layerOf.has('y')).toBe(false)
  })

  function assertNoEmptyLayerBands(result: ReturnType<typeof computeLayers>) {
    const countByLayer = new Map<number, number>()
    for (const layer of result.layerOf.values()) {
      countByLayer.set(layer, (countByLayer.get(layer) ?? 0) + 1)
    }
    for (const band of result.bands) {
      if (band.layer !== null) {
        expect(countByLayer.get(band.layer) ?? 0).toBeGreaterThan(0)
      }
    }
  }

  it('un self-loop de un inicial no deja bandas "Paso N" vacías', () => {
    const a = makeState({ id: 'a', is_initial: true, sort_order: 0 })
    const transitions = [makeTransition('a', 'a')]
    assertNoEmptyLayerBands(computeLayers([a], transitions))
  })

  it('un ciclo que vuelve a un estado de capa 0 no deja bandas vacías', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
    ]
    const transitions = [makeTransition('a', 'b'), makeTransition('b', 'a')]
    assertNoEmptyLayerBands(computeLayers(states, transitions))
  })

  it('dos cadenas iniciales de largo distinto no dejan bandas vacías', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'c', sort_order: 2 }),
      makeState({ id: 'z', is_initial: true, sort_order: 3 }),
    ]
    const transitions = [makeTransition('a', 'b'), makeTransition('b', 'c')]
    assertNoEmptyLayerBands(computeLayers(states, transitions))
  })

  it('ningún estado inicial no genera bandas "Paso N"', () => {
    const states = [
      makeState({ id: 'a', sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
    ]
    const transitions = [makeTransition('a', 'b')]
    const result = computeLayers(states, transitions)
    expect(result.bands).toEqual([{ label: 'Sin conexión', layer: null }])
    assertNoEmptyLayerBands(result)
  })

  it('todos los estados inalcanzables desde cualquier inicial no dejan bandas vacías', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'x', sort_order: 1 }),
      makeState({ id: 'y', sort_order: 2 }),
    ]
    const transitions = [makeTransition('x', 'y')]
    assertNoEmptyLayerBands(computeLayers(states, transitions))
  })

  it('invariante: ninguna banda alcanzable queda sin estados asignados, en varios grafos incluidos los cíclicos', () => {
    const graphs: Array<{
      states: VehicleState[]
      transitions: VehicleStateTransition[]
    }> = [
      // self-loop de un inicial
      {
        states: [makeState({ id: 'a', is_initial: true, sort_order: 0 })],
        transitions: [makeTransition('a', 'a')],
      },
      // ciclo b<->c colgando de un inicial
      {
        states: [
          makeState({ id: 'a', is_initial: true, sort_order: 0 }),
          makeState({ id: 'b', sort_order: 1 }),
          makeState({ id: 'c', sort_order: 2 }),
        ],
        transitions: [
          makeTransition('a', 'b'),
          makeTransition('b', 'c'),
          makeTransition('c', 'b'),
        ],
      },
      // ciclo que vuelve a un estado de capa 0
      {
        states: [
          makeState({ id: 'a', is_initial: true, sort_order: 0 }),
          makeState({ id: 'b', sort_order: 1 }),
        ],
        transitions: [makeTransition('a', 'b'), makeTransition('b', 'a')],
      },
      // dos cadenas iniciales de largo distinto
      {
        states: [
          makeState({ id: 'a', is_initial: true, sort_order: 0 }),
          makeState({ id: 'b', sort_order: 1 }),
          makeState({ id: 'c', sort_order: 2 }),
          makeState({ id: 'z', is_initial: true, sort_order: 3 }),
        ],
        transitions: [makeTransition('a', 'b'), makeTransition('b', 'c')],
      },
      // ningún estado inicial
      {
        states: [
          makeState({ id: 'a', sort_order: 0 }),
          makeState({ id: 'b', sort_order: 1 }),
        ],
        transitions: [makeTransition('a', 'b')],
      },
      // todos los estados inalcanzables desde cualquier inicial
      {
        states: [
          makeState({ id: 'a', is_initial: true, sort_order: 0 }),
          makeState({ id: 'x', sort_order: 1 }),
          makeState({ id: 'y', sort_order: 2 }),
        ],
        transitions: [makeTransition('x', 'y')],
      },
    ]
    for (const { states, transitions } of graphs) {
      assertNoEmptyLayerBands(computeLayers(states, transitions))
    }
  })
})

describe('computeNodePositions', () => {
  it('modo horizontal agrupa por capa y apila filas dentro de la columna', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'c', sort_order: 2 }),
    ]
    const transitions = [makeTransition('a', 'b'), makeTransition('a', 'c')]
    const layers = computeLayers(states, transitions)
    const result = computeNodePositions(states, layers, 2, 'h', false)
    const posB = result.positions.get('b')!
    const posC = result.positions.get('c')!
    expect(posB.col).toBe(1)
    expect(posC.col).toBe(1)
    expect(posB.y).not.toBe(posC.y)
    expect(result.bandCount).toBe(2)
  })

  it('un estado en Sin conexión se ubica en la columna siguiente a la última capa alcanzable', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
      makeState({ id: 'x', sort_order: 2 }),
    ]
    const transitions = [makeTransition('a', 'b')]
    const layers = computeLayers(states, transitions)
    const unreachableLayer = layers.bands.filter((b) => b.layer !== null).length
    const result = computeNodePositions(
      states,
      layers,
      unreachableLayer,
      'h',
      false,
    )
    expect(result.positions.get('x')!.col).toBe(unreachableLayer)
    expect(result.bandCount).toBe(unreachableLayer + 1)
  })

  it('modo vertical ignora las capas y ordena por sort_order', () => {
    const states = [
      makeState({ id: 'a', is_initial: true, sort_order: 0 }),
      makeState({ id: 'b', sort_order: 1 }),
    ]
    const layers = computeLayers(states, [])
    const result = computeNodePositions(states, layers, 0, 'v', false)
    const posA = result.positions.get('a')!
    const posB = result.positions.get('b')!
    expect(posA.col).toBe(0)
    expect(posB.col).toBe(0)
    expect(posA.y).toBeLessThan(posB.y)
    expect(result.bandCount).toBe(0)
  })

  it('el ancho de nodo vertical es menor en mobile', () => {
    const states = [makeState({ id: 'a', is_initial: true, sort_order: 0 })]
    const layers = computeLayers(states, [])
    const desktop = computeNodePositions(states, layers, 0, 'v', false)
    const mobile = computeNodePositions(states, layers, 0, 'v', true)
    expect(mobile.positions.get('a')!.w).toBeLessThan(
      desktop.positions.get('a')!.w,
    )
  })
})

describe('computeEdgePath', () => {
  it('dos nodos en columnas distintas generan una curva horizontal simple', () => {
    const from = { id: 'a', x: 0, y: 0, w: 176, h: 42, col: 0 }
    const to = { id: 'b', x: 212, y: 0, w: 176, h: 42, col: 1 }
    const edge = computeEdgePath(from, to, 'h')
    expect(edge.d.startsWith('M')).toBe(true)
    expect(edge.ex).toBe(to.x)
  })

  it('misma columna con destino más abajo usa el bulge hacia abajo', () => {
    const from = { id: 'a', x: 0, y: 0, w: 176, h: 42, col: 0 }
    const to = { id: 'b', x: 0, y: 100, w: 176, h: 42, col: 0 }
    const edge = computeEdgePath(from, to, 'h')
    expect(edge.ey).toBe(to.y)
  })

  it('misma columna con destino más arriba sale por el costado', () => {
    const from = { id: 'a', x: 0, y: 100, w: 176, h: 42, col: 0 }
    const to = { id: 'b', x: 0, y: 0, w: 176, h: 42, col: 0 }
    const edge = computeEdgePath(from, to, 'h')
    expect(edge.ex).toBe(to.x + to.w)
  })
})
