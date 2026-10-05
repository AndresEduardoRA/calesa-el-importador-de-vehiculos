import { describe, expect, it } from 'vitest'
import type { ChinaUnitState, ChinaUnitStateTransition } from '@/types/database'
import {
  chinaStateAsFlowState,
  chinaTransitionAsFlowTransition,
} from './china-flow-data'
import { buildFlowModel, stateDeletionBlockers } from './flow-model'

/**
 * C3 (docs/flujos-por-origen.md §12): la pestaña China cuenta las unidades por fase —`china_flow_counts()`
 * alimenta `vehicleCounts` y `historyCounts`, los nombres del contrato compartido con USA y Repuestos— y
 * el diálogo de borrar una fase con unidades lo anticipa, con el sustantivo de China.
 */

const NOW = '2026-10-04T00:00:00Z'

function state(over: Partial<ChinaUnitState> & { id: string }): ChinaUnitState {
  return {
    name: over.id,
    description: null,
    color: '#6b7280',
    icon: null,
    is_initial: false,
    is_final: false,
    sort_order: 0,
    is_active: true,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    stale_after_days: null,
    created_by: null,
    updated_by: null,
    created_at: NOW,
    updated_at: NOW,
    ...over,
  }
}

function transition(
  id: string,
  from: string,
  to: string,
): ChinaUnitStateTransition {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    created_by: null,
    created_at: NOW,
  }
}

function build(
  vehicleCounts: Record<string, number>,
  historyCounts: Record<string, number>,
) {
  return buildFlowModel({
    kind: 'china',
    states: [
      state({ id: 'a', name: 'Pagado', sort_order: 10, is_initial: true }),
      state({ id: 'b', name: 'En fábrica', sort_order: 20 }),
      state({ id: 'c', name: 'Entregado', sort_order: 30, is_final: true }),
    ].map(chinaStateAsFlowState),
    transitions: [
      chinaTransitionAsFlowTransition(transition('t1', 'a', 'b')),
      chinaTransitionAsFlowTransition(transition('t2', 'b', 'c')),
    ],
    requirements: [],
    documentTypes: [],
    vehicleCounts,
    historyCounts,
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 0,
    connections: { otherKind: 'parts', otherStates: [], incomingWaits: [] },
  })
}

const labels = (model: ReturnType<typeof build>, id: string) => {
  const vm = model.byId.get(id)
  return vm ? stateDeletionBlockers(vm, 'china').map((b) => b.label) : []
}

describe('la pestaña China con unidades', () => {
  it('cada fase lleva cuántas unidades están paradas y cuántas la tienen en su historial', () => {
    const model = build({ b: 3 }, { b: 5 })
    expect(model.byId.get('b')).toMatchObject({ vehicles: 3, inHistory: 5 })
    expect(model.byId.get('c')).toMatchObject({ vehicles: 0, inHistory: 0 })
  })

  it('el diálogo de borrar anticipa las unidades paradas y las del historial, en plural', () => {
    expect(labels(build({ b: 3 }, { b: 5 }), 'b')).toEqual([
      '3 unidades están acá ahora.',
      '5 unidades la tienen en su historial.',
    ])
  })

  it('y en singular', () => {
    expect(labels(build({ b: 1 }, { b: 1 }), 'b')).toEqual([
      '1 unidad está acá ahora.',
      '1 unidad la tiene en su historial.',
    ])
  })

  it('sin unidades no hay nada que anticipar (se puede borrar de verdad)', () => {
    expect(labels(build({}, {}), 'b')).toEqual([])
  })

  it('una fase que sólo tiene unidades en su historial lo dice sin decir que hay unidades acá', () => {
    expect(labels(build({}, { b: 2 }), 'b')).toEqual([
      '2 unidades la tienen en su historial.',
    ])
  })
})
