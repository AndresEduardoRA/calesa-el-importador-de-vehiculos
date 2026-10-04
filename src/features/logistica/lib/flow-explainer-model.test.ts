import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import { buildFlowExplainerModel } from './flow-explainer-model'

function state(id: string, over: Partial<VehicleState> = {}): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#111111',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: [],
    sort_order: 30,
    created_by: 'u',
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    is_active: true,
    is_logistics_phase: true,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    ...over,
  } as VehicleState
}

const base = {
  states: [state('entregado')],
  transitions: [],
  requirements: [],
  documentTypes: [],
}

describe('buildFlowExplainerModel: las esperas a otro flujo (E2)', () => {
  it('cada fase lleva sus esperas, las que bloquean primero y después por nombre', () => {
    const model = buildFlowExplainerModel({
      ...base,
      waits: [
        {
          id: '1',
          stateId: 'entregado',
          waitStateName: 'Zeta',
          isBlocking: false,
        },
        {
          id: '2',
          stateId: 'entregado',
          waitStateName: 'Beta',
          isBlocking: true,
        },
        {
          id: '3',
          stateId: 'entregado',
          waitStateName: 'Alfa',
          isBlocking: true,
        },
        {
          id: '4',
          stateId: 'otra',
          waitStateName: 'No es de esta fase',
          isBlocking: true,
        },
      ],
    })
    const phase = model.phaseById.get('entregado')!
    expect(phase.waits.map((w) => w.waitStateName)).toEqual([
      'Alfa',
      'Beta',
      'Zeta',
    ])
    // Lo que bloquea la fase cuenta las esperas bloqueantes; el ejemplo de «falta un
    // documento» sigue siendo de documentos (no inventa uno desde una espera).
    expect(phase.blockingCount).toBe(2)
    expect(model.blockingExample).toBeNull()
  })

  it('sin esperas el modelo es el de siempre', () => {
    const model = buildFlowExplainerModel(base)
    expect(model.phaseById.get('entregado')).toMatchObject({
      waits: [],
      requirements: [],
      blockingCount: 0,
    })
  })
})
