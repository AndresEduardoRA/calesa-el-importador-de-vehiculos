import { describe, expect, it } from 'vitest'
import {
  buildFlowModel,
  type BuildFlowModelInput,
} from '@/features/configuracion/lib/flow-model'
import { outOfRuleHeadline } from '@/features/configuracion/lib/phase-out-of-rule'
import type { OutOfRuleByPhase } from '@/lib/phase-out-of-rule'
import type { VehicleState } from '@/types/database'

/**
 * «Revisar» (H3 lo dejó anotado: no tenía este chequeo): una línea por fase con entidades fuera de
 * regla, con su cantidad y el enlace (`stateId`) al inspector. La cantidad es la del título del
 * bloque «Fuera de regla» de esa fase, porque sale de la misma lista.
 */

function makeState(over: Partial<VehicleState> & { id: string }): VehicleState {
  return {
    name: over.id,
    color: '#6b7280',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 0,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: true,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'user-1',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

const STATES = [
  makeState({ id: 's1', name: 'Pagado', sort_order: 1, is_initial: true }),
  makeState({ id: 's2', name: 'Embarcado', sort_order: 2 }),
  makeState({ id: 's3', name: 'Entregado', sort_order: 3, is_final: true }),
]

function build(over: Partial<BuildFlowModelInput> = {}) {
  return buildFlowModel({
    kind: 'china',
    states: STATES,
    transitions: [],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 0,
    ...over,
  })
}

const entity = (id: string) => ({
  id,
  name: id,
  href: `/china/unidades/${id}`,
  fields: ['Contenedor'],
  docs: [],
})

const outOfRule: OutOfRuleByPhase = {
  s2: { total: 3, items: [entity('a'), entity('b'), entity('c')] },
  s3: { total: 1, items: [entity('d')] },
}

const lines = (m: ReturnType<typeof build>) =>
  m.checks.filter((c) => c.key.startsWith('fuera-de-regla:'))

describe('«Revisar»: fases con entidades fuera de regla', () => {
  it('una línea por fase afectada, en el orden de la pantalla, con su cantidad y el id de la fase', () => {
    expect(
      lines(build({ outOfRule })).map((c) => [c.label, c.stateId]),
    ).toEqual([
      ['«Embarcado»: 3 unidades fuera de regla', 's2'],
      ['«Entregado»: 1 unidad fuera de regla', 's3'],
    ])
  })

  it('la cantidad es la del título del bloque del inspector: no puede contradecirlo', () => {
    for (const [stateId, phase] of Object.entries(outOfRule)) {
      const line = lines(build({ outOfRule })).find(
        (c) => c.stateId === stateId,
      )
      expect(line?.label).toContain(outOfRuleHeadline('china', phase.total))
    }
  })

  it('es una alerta (rojo) y no hay un «todo bien» verde cuando nadie figura', () => {
    expect(lines(build({ outOfRule })).every((c) => c.tone === 'rust')).toBe(
      true,
    )
    expect(lines(build({ outOfRule: {} }))).toEqual([])
    expect(lines(build())).toEqual([])
  })

  it('una fase con total 0 no tiene línea', () => {
    expect(
      lines(build({ outOfRule: { s2: { total: 0, items: [] } } })),
    ).toEqual([])
  })
})
