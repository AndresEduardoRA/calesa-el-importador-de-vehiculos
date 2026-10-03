import { describe, expect, it } from 'vitest'
import type { VehicleState, VehicleStateTransition } from '@/types/database'
import { FLOW_FIELDS, PART_FLOW_FIELDS } from './flow-fields'
import {
  buildFlowChecks,
  buildFlowModel,
  countNoun,
  FLOW_CAPABILITIES,
  flowFromQuery,
  stateCascade,
  stateDeletionBlockers,
  type FlowKind,
} from './flow-model'

/**
 * La tabla de capacidades por flujo (§1.3 de docs/repuestos-y-flujos.md): qué
 * secciones del inspector y qué chequeos aplican a vehículos y a repuestos.
 * Los tests de `flow-model.test.ts` no cambian: sin `kind` todo es vehículos.
 */

function state(id: string, over: Partial<VehicleState> = {}): VehicleState {
  return {
    id,
    name: id,
    color: '#1d4ed8',
    description: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 10,
    allowed_roles: [],
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    icon: null,
    is_client_visible: false,
    is_logistics_phase: false,
    is_public_listing: false,
    stale_after_days: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'u',
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    ...over,
  }
}

function transition(
  id: string,
  from: string,
  to: string,
): VehicleStateTransition {
  return {
    id,
    from_state_id: from,
    to_state_id: to,
    allowed_roles: null,
    created_at: '2026-01-01T00:00:00Z',
    created_by: 'u',
  }
}

function model(kind?: FlowKind) {
  return buildFlowModel({
    ...(kind ? { kind } : {}),
    states: [
      state('A', { is_initial: true, sort_order: 10 }),
      state('B', { sort_order: 20 }),
      state('C', { sort_order: 30 }),
    ],
    transitions: [transition('t1', 'A', 'B'), transition('t2', 'B', 'C')],
    requirements: [],
    documentTypes: [],
    vehicleCounts: {},
    historyCounts: {},
    autoAssignCounts: {},
    durations: [],
    staleDefaultDays: 15,
  })
}

describe('FLOW_CAPABILITIES', () => {
  it('vehículos tiene todas las secciones y la regla de roles del enum', () => {
    expect(FLOW_CAPABILITIES.vehicles).toMatchObject({
      logisticsPhase: true,
      staleAlert: true,
      publicShowcase: true,
      clientPortal: true,
      arrivalMarker: true,
      roleRule: 'vehicle',
      documentCatalog: 'modal',
    })
    expect(FLOW_CAPABILITIES.vehicles.requirementFields).toBe(FLOW_FIELDS)
  })

  it('repuestos no tiene logística, demora, vitrina, portal ni «cuenta como llegada»; sus roles son sólo por fase', () => {
    expect(FLOW_CAPABILITIES.parts).toMatchObject({
      logisticsPhase: false,
      staleAlert: false,
      publicShowcase: false,
      clientPortal: false,
      arrivalMarker: false,
      roleRule: 'phase',
      documentCatalog: 'page',
    })
  })

  it('el catálogo de datos de repuestos es el suyo (item.* y project.*), no el de vehículos', () => {
    expect(FLOW_CAPABILITIES.parts.requirementFields).toBe(PART_FLOW_FIELDS)
    expect(PART_FLOW_FIELDS).toHaveLength(16)
    expect(
      PART_FLOW_FIELDS.every(
        (f) =>
          f.fieldKey.startsWith('item.') ||
          f.fieldKey === 'project.vehicle_arrived' ||
          f.fieldKey === 'project.client_paid',
      ),
    ).toBe(true)
  })

  it('cada flujo se nombra en femenino-masculino correcto: un vehículo, un repuesto', () => {
    expect(countNoun('vehicles', 1)).toBe('1 vehículo')
    expect(countNoun('vehicles', 3)).toBe('3 vehículos')
    expect(countNoun('parts', 1)).toBe('1 repuesto')
    expect(countNoun('parts', 0)).toBe('0 repuestos')
  })
})

describe('el chequeo «umbral» de «Revisar»', () => {
  it('corre en vehículos (por defecto y explícito) y dice cuántas fases usan el umbral por defecto', () => {
    for (const m of [model(), model('vehicles')]) {
      expect(m.checks.map((c) => c.key)).toContain('umbral')
    }
  })

  it('no corre en repuestos: no tienen stale_after_days', () => {
    expect(model('parts').checks.map((c) => c.key)).not.toContain('umbral')
    const chain = model('parts').chain
    expect(buildFlowChecks(chain, 'parts').map((c) => c.key)).not.toContain(
      'umbral',
    )
  })

  it('los demás chequeos corren igual en los dos flujos', () => {
    const keys = (kind: FlowKind) =>
      model(kind)
        .checks.map((c) => c.key)
        .filter((k) => k !== 'umbral')
    expect(keys('parts')).toEqual(keys('vehicles'))
    // C no tiene salida: el chequeo de «sin salida» aplica a los dos.
    expect(keys('parts')).toContain('sin-salida')
  })
})

describe('stateCascade: lo que se va con la fase', () => {
  it('cuenta las transiciones de entrada y de salida y los requisitos', () => {
    const m = buildFlowModel({
      kind: 'parts',
      states: [state('A', { is_initial: true }), state('B'), state('C')],
      transitions: [transition('t1', 'A', 'B'), transition('t2', 'B', 'C')],
      requirements: [
        {
          id: 'r1',
          state_id: 'B',
          kind: 'document',
          document_type_id: 'd1',
          field_key: null,
          min_files: 1,
          max_files: null,
          allowed_mime_types: null,
          is_blocking: false,
          notes: null,
          created_by: null,
          created_at: '2026-01-01T00:00:00Z',
        },
      ],
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 0,
    })
    const b = m.byId.get('B')!
    expect(stateCascade(b)).toEqual({
      transitions: 2,
      requirements: 1,
      label: '2 transiciones y 1 requisito',
    })
    // A sólo tiene una salida y ningún requisito: nombra sólo lo que hay.
    expect(stateCascade(m.byId.get('A')!)).toEqual({
      transitions: 1,
      requirements: 0,
      label: '1 transición',
    })
  })

  it('una fase suelta no se lleva nada y no inventa un texto', () => {
    const m = buildFlowModel({
      states: [state('A')],
      transitions: [],
      requirements: [],
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 15,
    })
    expect(stateCascade(m.byId.get('A')!).label).toBeNull()
  })
})

describe('stateDeletionBlockers según el flujo', () => {
  it('con ítems en la fase, el motivo nombra repuestos; en vehículos, vehículos', () => {
    const vm = {
      ...model().byId.get('B')!,
      vehicles: 2,
    }
    expect(stateDeletionBlockers(vm, 'parts').map((b) => b.label)).toEqual([
      '2 repuestos están acá ahora.',
    ])
    expect(stateDeletionBlockers(vm).map((b) => b.label)).toEqual([
      '2 vehículos están acá ahora.',
    ])
  })

  it('la fase inicial no se borra y lo dice con el sustantivo del flujo', () => {
    const a = model().byId.get('A')!
    expect(stateDeletionBlockers(a, 'parts')[0]?.label).toBe(
      'Es la fase inicial: todo repuesto nuevo entra por acá.',
    )
    expect(stateDeletionBlockers(a)[0]?.label).toBe(
      'Es la fase inicial: todo vehículo nuevo entra por acá.',
    )
  })
})

describe('flowFromQuery', () => {
  it('traduce ?flujo= y trata cualquier otra cosa como «ninguno», nunca como un error', () => {
    expect(flowFromQuery('repuestos')).toBe('parts')
    expect(flowFromQuery('vehiculos')).toBe('vehicles')
    expect(flowFromQuery(['repuestos', 'vehiculos'])).toBe('parts')
    expect(flowFromQuery('motos')).toBeNull()
    expect(flowFromQuery('')).toBeNull()
    expect(flowFromQuery(undefined)).toBeNull()
  })
})
