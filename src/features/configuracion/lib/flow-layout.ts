import type { VehicleState, VehicleStateTransition } from '@/types/database'

export type FlowOrientation = 'h' | 'v'

export interface FlowBand {
  label: string
  /** `null` para la banda "Sin conexión". */
  layer: number | null
}

export interface FlowLayers {
  /** Estado -> índice de capa (0-based). Solo incluye estados alcanzables. */
  layerOf: Map<string, number>
  /** Ids no alcanzables desde ningún estado `is_initial`. */
  unreachable: Set<string>
  /** Una banda por capa alcanzable ("Paso 1", "Paso 2"…) + "Sin conexión" al final si aplica. */
  bands: FlowBand[]
}

function sortedStates(states: VehicleState[]): VehicleState[] {
  return [...states].sort((a, b) => {
    if (a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

function buildOutEdges(
  states: VehicleState[],
  transitions: VehicleStateTransition[],
): Map<string, string[]> {
  const ids = new Set(states.map((s) => s.id))
  const outEdges = new Map<string, string[]>()
  for (const t of transitions) {
    if (!ids.has(t.from_state_id) || !ids.has(t.to_state_id)) {
      continue
    }
    const list = outEdges.get(t.from_state_id)
    if (list) {
      list.push(t.to_state_id)
    } else {
      outEdges.set(t.from_state_id, [t.to_state_id])
    }
  }
  return outEdges
}

/**
 * Deriva capas por camino más largo desde los estados `is_initial`, y agrupa
 * lo inalcanzable en una banda final "Sin conexión". `vehicle_states` no
 * tiene ningún campo de fase real — esto reemplaza esa noción.
 */
export function computeLayers(
  states: VehicleState[],
  transitions: VehicleStateTransition[],
): FlowLayers {
  const ordered = sortedStates(states)
  const outEdges = buildOutEdges(states, transitions)

  const inEdges = new Map<string, string[]>()
  for (const [from, tos] of outEdges) {
    for (const to of tos) {
      const list = inEdges.get(to)
      if (list) {
        list.push(from)
      } else {
        inEdges.set(to, [from])
      }
    }
  }

  // Alcanzabilidad: clausura transitiva hacia adelante desde cada inicial.
  const reachable = new Set<string>()
  const queue = ordered.filter((s) => s.is_initial).map((s) => s.id)
  for (const id of queue) {
    reachable.add(id)
  }
  while (queue.length > 0) {
    const id = queue.pop()!
    for (const next of outEdges.get(id) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next)
        queue.push(next)
      }
    }
  }

  const reachableOrdered = ordered.filter((s) => reachable.has(s.id))
  const layerOf = new Map<string, number>()
  for (const s of reachableOrdered) {
    layerOf.set(s.id, s.is_initial ? 0 : -1)
  }

  // Punto fijo acotado: cada pasada relaja capas desde predecesores ya
  // asignados en la snapshot de esa pasada, así una arista que cerraría un
  // ciclo respecto a esa pasada no se sigue — corta el ciclo en vez de
  // colgar el cálculo.
  for (let pass = 0; pass < reachableOrdered.length; pass++) {
    const snapshot = new Map(layerOf)
    let changed = false
    for (const s of reachableOrdered) {
      let best = snapshot.get(s.id)!
      for (const from of inEdges.get(s.id) ?? []) {
        const fromLayer = snapshot.get(from)
        if (fromLayer != null && fromLayer >= 0) {
          best = Math.max(best, fromLayer + 1)
        }
      }
      if (best !== snapshot.get(s.id)) {
        layerOf.set(s.id, best)
        changed = true
      }
    }
    if (!changed) {
      break
    }
  }
  // Red de seguridad: cualquier alcanzable que haya quedado sin asignar
  // (no debería pasar si la alcanzabilidad se calculó bien) va a la capa 0.
  for (const s of reachableOrdered) {
    if (layerOf.get(s.id) === -1) {
      layerOf.set(s.id, 0)
    }
  }

  // Compactar: el punto fijo acotado empuja a los miembros de un ciclo una
  // capa por pasada (no convergen parejo), así que pueden saltar capas
  // intermedias que ningún otro estado ocupa. Se renumeran las capas
  // realmente ocupadas a un rango denso 0..k-1, preservando el orden
  // relativo, para que ninguna banda "Paso N" quede sin estados. En un
  // grafo sin ciclos la asignación por camino más largo ya es densa, así
  // que este remapeo es la identidad.
  const occupiedLayers = [...new Set(layerOf.values())].sort((a, b) => a - b)
  const denseLayer = new Map(occupiedLayers.map((layer, i) => [layer, i]))
  for (const [id, layer] of layerOf) {
    layerOf.set(id, denseLayer.get(layer)!)
  }

  const unreachable = new Set(
    ordered.filter((s) => !reachable.has(s.id)).map((s) => s.id),
  )

  const maxLayer = Math.max(-1, ...[...layerOf.values()])
  const bands: FlowBand[] = []
  for (let i = 0; i <= maxLayer; i++) {
    bands.push({ label: `Paso ${i + 1}`, layer: i })
  }
  if (unreachable.size > 0) {
    bands.push({ label: 'Sin conexión', layer: null })
  }

  return { layerOf, unreachable, bands }
}

export const FLOW_GEOMETRY = {
  COL_W: 212,
  NODE_W: 176,
  NODE_H: 42,
  ROW_H: 56,
  V_ROW_H: 62,
  V_NODE_W: 300,
  V_NODE_W_MOBILE: 268,
} as const

export interface NodeRect {
  id: string
  x: number
  y: number
  w: number
  h: number
  col: number
}

export interface FlowLayout {
  positions: Map<string, NodeRect>
  canvasW: number
  canvasH: number
  bandCount: number
}

/**
 * Posiciones de nodo para ambas orientaciones. `unreachableLayer` es el
 * índice de columna que usan los estados de la banda "Sin conexión" en modo
 * horizontal (normalmente `bands.length - 1` cuando esa banda existe).
 */
export function computeNodePositions(
  states: VehicleState[],
  layers: FlowLayers,
  unreachableLayer: number,
  orientation: FlowOrientation,
  mobile: boolean,
): FlowLayout {
  const { COL_W, NODE_W, NODE_H, ROW_H, V_ROW_H, V_NODE_W, V_NODE_W_MOBILE } =
    FLOW_GEOMETRY
  const ordered = sortedStates(states)
  const positions = new Map<string, NodeRect>()

  if (orientation === 'v') {
    const w = mobile ? V_NODE_W_MOBILE : V_NODE_W
    ordered.forEach((s, i) => {
      positions.set(s.id, {
        id: s.id,
        x: 18,
        y: 20 + i * V_ROW_H,
        w,
        h: NODE_H,
        col: 0,
      })
    })
    return {
      positions,
      canvasW: 18 * 2 + w,
      canvasH: 20 + ordered.length * V_ROW_H + 8,
      bandCount: 0,
    }
  }

  const colOf = (id: string): number =>
    layers.layerOf.get(id) ?? unreachableLayer
  const rowsPerCol = new Map<number, number>()
  for (const s of ordered) {
    const col = colOf(s.id)
    const row = rowsPerCol.get(col) ?? 0
    rowsPerCol.set(col, row + 1)
    positions.set(s.id, {
      id: s.id,
      x: col * COL_W + 19,
      y: 46 + row * ROW_H,
      w: NODE_W,
      h: NODE_H,
      col,
    })
  }
  const bandCount = Math.max(0, ...rowsPerCol.keys()) + 1
  const maxRows = Math.max(1, ...rowsPerCol.values())
  return {
    positions,
    canvasW: bandCount * COL_W + 8,
    canvasH: 46 + maxRows * ROW_H + 16,
    bandCount,
  }
}

export interface FlowEdge {
  d: string
  fromId: string
  toId: string
  ex: number
  ey: number
}

/** Puerto directo de la geometría de arista del prototipo (curvas cúbicas). */
export function computeEdgePath(
  from: NodeRect,
  to: NodeRect,
  orientation: FlowOrientation,
): FlowEdge {
  if (orientation === 'h' && from.col !== to.col) {
    const x1 = from.x + from.w
    const y1 = from.y + from.h / 2
    const x2 = to.x
    const y2 = to.y + to.h / 2
    const mx = (x1 + x2) / 2
    return {
      d: `M${x1} ${y1} C${mx} ${y1},${mx} ${y2},${x2} ${y2}`,
      fromId: from.id,
      toId: to.id,
      ex: x2,
      ey: y2,
    }
  }

  const x1 = from.x + from.w / 2
  const y1 = from.y + from.h
  const x2 = to.x + to.w / 2
  const y2 = to.y
  const bulge = orientation === 'h' ? 26 : 18

  if (y2 < y1) {
    const side = from.x + from.w + 14
    const fy = from.y + from.h / 2
    const ty = to.y + to.h / 2
    return {
      d: `M${from.x + from.w} ${fy} C${side} ${fy},${side} ${ty},${to.x + to.w} ${ty}`,
      fromId: from.id,
      toId: to.id,
      ex: to.x + to.w,
      ey: ty,
    }
  }

  return {
    d: `M${x1} ${y1} C${x1} ${y1 + bulge},${x2} ${y2 - bulge},${x2} ${y2}`,
    fromId: from.id,
    toId: to.id,
    ex: x2,
    ey: y2,
  }
}
