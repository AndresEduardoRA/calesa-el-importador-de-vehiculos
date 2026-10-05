import { describe, expect, it } from 'vitest'
import type {
  PartDocumentType,
  PartState,
  PartStateRequirement,
  PartStateTransition,
} from '@/types/database'
import { buildFlowModel } from './flow-model'
import {
  partDocumentTypeAsDocumentType,
  partRequirementAsFlowRequirement,
  partStateAsFlowState,
  partTransitionAsFlowTransition,
} from './part-flow-data'

function state(id: string, over: Partial<PartState> = {}): PartState {
  return {
    id,
    name: id,
    description: null,
    color: '#336699',
    icon: null,
    is_initial: false,
    is_final: false,
    is_active: true,
    sort_order: 10,
    created_by: null,
    created_at: '2026-10-02T00:00:00Z',
    updated_at: '2026-10-02T00:00:00Z',
    updated_by: null,
    allows_container_assignment: true,
    ...over,
  }
}

describe('adaptadores del flujo de repuestos', () => {
  it('una fase conserva su forma y recibe valores neutros en lo que sólo es de vehículos', () => {
    const adapted = partStateAsFlowState(
      state('COMPRANDO', { is_initial: true, sort_order: 20 }),
    )
    expect(adapted).toMatchObject({
      id: 'COMPRANDO',
      name: 'COMPRANDO',
      is_initial: true,
      sort_order: 20,
      allowed_roles: [],
      is_logistics_phase: false,
      stale_after_days: null,
      is_public_listing: false,
      is_client_visible: false,
      client_label: null,
      client_description: null,
    })
  })

  it('una transición de repuestos no tiene lista propia: manda la regla de la fase (allowed_roles = null)', () => {
    const t: PartStateTransition = {
      id: 't1',
      from_state_id: 'a',
      to_state_id: 'b',
      created_by: null,
      created_at: '2026-10-02T00:00:00Z',
    }
    expect(partTransitionAsFlowTransition(t).allowed_roles).toBeNull()
  })

  it('los requisitos pasan tal cual (más la columna de espera del otro flujo, en null): las dos tablas tienen las mismas columnas', () => {
    const r: PartStateRequirement = {
      id: 'r1',
      state_id: 'a',
      kind: 'document',
      document_type_id: 'd1',
      field_key: null,
      min_files: 2,
      max_files: 4,
      allowed_mime_types: ['application/pdf'],
      is_blocking: true,
      notes: null,
      created_by: null,
      created_at: '2026-10-02T00:00:00Z',
      wait_vehicle_state_id: null,
      wait_china_state_id: null,
    }
    expect(partRequirementAsFlowRequirement(r)).toEqual({
      ...r,
      wait_part_state_id: null,
    })
  })

  it('un tipo de documento de repuestos no es visible para el portal del cliente', () => {
    const d: PartDocumentType = {
      id: 'd1',
      name: 'Factura',
      description: null,
      is_active: true,
      sort_order: 1,
      created_by: null,
      created_at: '2026-10-02T00:00:00Z',
      updated_at: '2026-10-02T00:00:00Z',
      updated_by: null,
    }
    expect(partDocumentTypeAsDocumentType(d)).toMatchObject({
      id: 'd1',
      name: 'Factura',
      is_client_visible_allowed: false,
    })
  })

  it('alimentan a buildFlowModel: la cadena, las salidas y la entrada por transición salen como en vehículos', () => {
    const states = [
      state('A', { is_initial: true, sort_order: 10 }),
      state('B', { sort_order: 20 }),
      state('Z', { is_final: true, sort_order: 30 }),
    ].map(partStateAsFlowState)
    const transitions = [
      { id: 't1', from_state_id: 'A', to_state_id: 'B' },
      { id: 't2', from_state_id: 'B', to_state_id: 'Z' },
    ].map((t) =>
      partTransitionAsFlowTransition({
        ...t,
        created_by: null,
        created_at: '2026-10-02T00:00:00Z',
      }),
    )
    const model = buildFlowModel({
      kind: 'parts',
      states,
      transitions,
      requirements: [],
      documentTypes: [],
      vehicleCounts: {},
      historyCounts: {},
      autoAssignCounts: {},
      durations: [],
      staleDefaultDays: 15,
    })
    expect(model.kind).toBe('parts')
    expect(model.chain.map((v) => v.state.name)).toEqual(['A', 'B'])
    expect(model.exits.map((v) => v.state.name)).toEqual(['Z'])
    expect(model.byId.get('B')?.incoming).toEqual([
      expect.objectContaining({ transitionId: 't1', allowedRoles: null }),
    ])
  })
})
