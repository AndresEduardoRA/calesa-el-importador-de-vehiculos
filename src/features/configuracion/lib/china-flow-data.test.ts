import { describe, expect, it } from 'vitest'
import type {
  ChinaUnitState,
  ChinaUnitStateRequirement,
  ChinaUnitStateTransition,
} from '@/types/database'
import {
  chinaRequirementAsFlowRequirement,
  chinaStateAsFlowState,
  chinaTransitionAsFlowTransition,
  chinaDocumentTypeAsDocumentType,
} from './china-flow-data'
import {
  buildFlowModel,
  FLOW_STRUCTURE,
  stateDeletionBlockers,
} from './flow-model'
import { CHINA_FLOW_FIELDS } from './flow-fields'
import { FLOW_SUPPORT, resolveFlowRules } from './flow-rules'
import { FLOW_TABS, FLOW_WRITE_KEY } from './flow-access'
import { FLUJOS_AUDIT_TABLES } from '../queries/flujos-audit'
import {
  describePartRule,
  nobodyCanMoveMessage,
  nobodyCanMoveTo,
} from './part-role-rules'

/**
 * C1 (docs/flujos-por-origen.md §1.1, §6.3): el flujo China entra al motor de la pantalla
 * adaptando sus filas a la forma de las de vehículos, igual que Repuestos (`part-flow-data`).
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

function wait(
  id: string,
  stateId: string,
  partStateId: string,
  isBlocking = false,
): ChinaUnitStateRequirement {
  return {
    id,
    state_id: stateId,
    kind: 'wait',
    field_key: null,
    wait_part_state_id: partStateId,
    document_type_id: null,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    is_blocking: isBlocking,
    notes: null,
    created_by: null,
    created_at: NOW,
  }
}

describe('los adaptadores de China al motor de la pantalla', () => {
  it('una fase conserva su aspecto, su orden y su umbral de demora (D1), y las columnas de USA van neutras (ninguna sección que las muestre se renderiza en China)', () => {
    const vm = chinaStateAsFlowState(
      state({
        id: 'c1',
        name: 'En fábrica',
        color: '#123456',
        sort_order: 5,
        stale_after_days: null,
      }),
    )
    expect(vm).toMatchObject({
      id: 'c1',
      name: 'En fábrica',
      color: '#123456',
      sort_order: 5,
      is_active: true,
      allowed_roles: [],
      is_logistics_phase: false,
      stale_after_days: null,
      is_public_listing: false,
      is_client_visible: false,
      counts_as_parts_arrival: false,
      allows_container_assignment: true,
    })
  })

  it('el umbral propio de la fase pasa tal cual: un valor, 0 (opt-out) o null (hereda)', () => {
    for (const own of [7, 0, null]) {
      expect(
        chinaStateAsFlowState(state({ id: 'c', stale_after_days: own }))
          .stale_after_days,
      ).toBe(own)
    }
  })

  it('una transición va sin lista propia: manda la fase (§6.3)', () => {
    expect(
      chinaTransitionAsFlowTransition(transition('t', 'a', 'b')),
    ).toMatchObject({
      id: 't',
      from_state_id: 'a',
      to_state_id: 'b',
      allowed_roles: null,
    })
  })

  it('una espera conserva la fase de Repuestos que espera y trae las columnas de documento en su valor neutro', () => {
    const row = chinaRequirementAsFlowRequirement(wait('w', 'c1', 'p1', true))
    expect(row).toMatchObject({
      id: 'w',
      kind: 'wait',
      wait_part_state_id: 'p1',
      is_blocking: true,
      document_type_id: null,
      min_files: 1,
      max_files: null,
      allowed_mime_types: null,
    })
  })

  it('un requisito de documento (C5) conserva el tipo, la cantidad y los formatos tal cual', () => {
    const row = chinaRequirementAsFlowRequirement({
      ...wait('d', 'c1', 'p1', true),
      kind: 'document',
      wait_part_state_id: null,
      document_type_id: 'tipo-bl',
      min_files: 2,
      max_files: 3,
      allowed_mime_types: ['application/pdf'],
    })
    expect(row).toMatchObject({
      id: 'd',
      kind: 'document',
      document_type_id: 'tipo-bl',
      wait_part_state_id: null,
      min_files: 2,
      max_files: 3,
      allowed_mime_types: ['application/pdf'],
      is_blocking: true,
    })
  })

  it('un tipo de documento de China se ve como uno de USA para el motor, sin el portal del cliente (C5)', () => {
    expect(
      chinaDocumentTypeAsDocumentType({
        id: 'tipo-bl',
        name: 'BL',
        description: 'Conocimiento de embarque',
        sort_order: 10,
        is_active: true,
        created_by: null,
        updated_by: null,
        created_at: NOW,
        updated_at: NOW,
      }),
    ).toMatchObject({
      id: 'tipo-bl',
      name: 'BL',
      description: 'Conocimiento de embarque',
      sort_order: 10,
      is_active: true,
      is_client_visible_allowed: false,
    })
  })
})

describe('el modelo de la pantalla con fases de China', () => {
  const states = [
    state({ id: 'a', name: 'Pagado', sort_order: 10, is_initial: true }),
    state({ id: 'b', name: 'En fábrica', sort_order: 20 }),
    state({ id: 'c', name: 'Entregado', sort_order: 30, is_final: true }),
  ]
  const build = (requirements: ChinaUnitStateRequirement[]) =>
    buildFlowModel({
      kind: 'china',
      states: states.map(chinaStateAsFlowState),
      transitions: [
        chinaTransitionAsFlowTransition(transition('t1', 'a', 'b')),
        chinaTransitionAsFlowTransition(transition('t2', 'b', 'c')),
      ],
      requirements: requirements.map(chinaRequirementAsFlowRequirement),
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 0,
      connections: {
        otherKind: 'parts',
        otherStates: [
          {
            id: 'p1',
            name: 'Instalado',
            isActive: true,
            isFinal: false,
            sortOrder: 20,
            countsAsArrival: false,
          },
        ],
        incomingWaits: [],
      },
    })

  it('arma la cadena y las salidas como en los otros flujos', () => {
    const model = build([])
    expect(model.kind).toBe('china')
    expect(model.chain.map((v) => v.state.name)).toEqual([
      'Pagado',
      'En fábrica',
    ])
    expect(model.exits.map((v) => v.state.name)).toEqual(['Entregado'])
  })

  it('una espera se nombra «Espera a «fase» de Repuestos» y entra a las conexiones del flujo', () => {
    const model = build([wait('w', 'b', 'p1', true)])
    const req = model.byId.get('b')?.requirements[0]
    expect(req).toMatchObject({ kind: 'wait', isBlocking: true })
    expect(req?.wait).toMatchObject({ flow: 'parts', stateName: 'Instalado' })
    expect(model.connections.otherKind).toBe('parts')
    expect(model.connections.waits).toHaveLength(1)
    expect(model.connections.waits[0]).toMatchObject({
      stateFlow: 'china',
      waitFlow: 'parts',
      waitStateName: 'Instalado',
    })
    expect(model.connections.awaitedBy).toEqual([])
  })

  it('borrar la fase inicial lo explica con el sustantivo de China', () => {
    const model = build([])
    const vm = model.byId.get('a')
    expect(
      vm && stateDeletionBlockers(vm, 'china').map((b) => b.label),
    ).toEqual(['Es la fase inicial: toda unidad nueva entra por acá.'])
  })
})

describe('lo que el código sabe hacer en China (FLOW_STRUCTURE, FLOW_SUPPORT, pestañas y auditoría)', () => {
  it('se arma como Repuestos —regla de roles por fase, sin enum—, con sus datos unit.* (C2), su catálogo de documentos en una página aparte (C5) y su fase de llegada (C6)', () => {
    expect(FLOW_STRUCTURE.china).toMatchObject({
      roleRule: 'phase',
      arrivalMarker: true,
      documentCatalog: 'page',
      documentCatalogLabel: 'Tipos de documento de China',
      noun: { one: 'unidad', many: 'unidades' },
    })
    expect(FLOW_STRUCTURE.china.requirementFields).toBe(CHINA_FLOW_FIELDS)
    expect(CHINA_FLOW_FIELDS.map((f) => f.fieldKey)).toEqual([
      'unit.vin',
      'unit.carrier',
      'unit.origin_port',
      'unit.destination_port',
      'unit.container_number',
      'unit.booking_reference',
      'unit.departed_at',
      'unit.eta',
    ])
  })

  it('soporta sólo la demora (D1) y nace apagada: lo de hoy sigue siendo ninguna regla encendida', () => {
    expect(FLOW_SUPPORT.china).toEqual({
      logistics: false,
      stale_alert: true,
      public_showcase: false,
      client_portal: false,
    })
    expect(Object.values(resolveFlowRules('china'))).toEqual([
      false,
      false,
      false,
      false,
    ])
  })

  it('es la segunda pestaña, y su clave es flows.china.write', () => {
    expect(FLOW_TABS).toEqual(['usa', 'china', 'parts'])
    expect(FLOW_WRITE_KEY.china).toBe('flows.china.write')
  })

  it('su historial se acota por las tres tablas de China, que no son las de ningún otro flujo', () => {
    expect([...FLUJOS_AUDIT_TABLES.china].sort()).toEqual([
      'china_unit_state_requirements',
      'china_unit_state_transitions',
      'china_unit_states',
    ])
    const others = [...FLUJOS_AUDIT_TABLES.usa, ...FLUJOS_AUDIT_TABLES.parts]
    for (const table of FLUJOS_AUDIT_TABLES.china) {
      expect(others).not.toContain(table)
    }
  })
})

describe('la regla de roles por fase, dicha para China', () => {
  const grants = {
    roles: [
      {
        id: 'r1',
        key: 'enc',
        name: 'Encargado',
        isSystem: false,
        isDominated: true,
        missingPermissions: [],
      },
    ],
    byState: {},
    byTransition: {},
    advanceHolders: [] as string[][],
  }

  it('nombra unidades y no repuestos', () => {
    expect(describePartRule([], grants, 'china')).toBe(
      'Cualquiera que tenga el permiso de mover unidades de fase.',
    )
    expect(describePartRule(['r1'], grants, 'china')).toBe(
      'Quien tenga el permiso de mover unidades de fase y además el rol «Encargado».',
    )
    expect(
      nobodyCanMoveMessage({
        stateName: 'En fábrica',
        roleIds: ['r1'],
        grants,
        flow: 'china',
      }),
    ).toBe(
      'Nadie puede mover unidades hasta «En fábrica»: el rol «Encargado» no lo tiene ninguna persona que tenga el permiso de mover unidades de fase.',
    )
  })

  it('el aviso por defecto sigue siendo el de repuestos', () => {
    expect(describePartRule([], grants)).toBe(
      'Cualquiera que tenga el permiso de mover repuestos de fase.',
    )
  })

  it('sin `advanceHolders` (no se sabe quién tiene la clave de mover) no se inventa el aviso «nadie puede mover»', () => {
    const { advanceHolders: _unused, ...withoutHolders } = grants
    void _unused
    expect(nobodyCanMoveTo(['r1'], {})).toBe(false)
    expect(
      nobodyCanMoveMessage({
        stateName: 'En fábrica',
        roleIds: ['r1'],
        grants: withoutHolders,
        flow: 'china',
      }),
    ).toBeNull()
  })
})
