import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { LogisticsStep, LogisticsStepStatus } from './stepper-status'
import { buildPhaseRailColumns } from './phase-rail'

function state(
  id: string,
  sortOrder: number,
  overrides: Partial<VehicleState> = {},
): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#111111',
    icon: null,
    is_initial: false,
    is_final: false,
    allowed_roles: [],
    sort_order: sortOrder,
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
    ...overrides,
  } as VehicleState
}

function step(
  id: string,
  status: LogisticsStepStatus,
  completedAt: string | null = null,
): LogisticsStep {
  return { state: state(id, 30), status, completedAt, blockedReason: null }
}

const STEPS = [
  step('patio-usa', 'completo', '2026-08-01T00:00:00Z'),
  step('embarcado', 'completo', '2026-08-09T18:00:00Z'),
  step('en-transito', 'en_curso'),
  step('nacionalizacion', 'sin_registro'),
]

describe('buildPhaseRailColumns', () => {
  it('devuelve [] sin fase actual — no hay antes/ahora/después que armar', () => {
    expect(
      buildPhaseRailColumns({
        steps: STEPS,
        currentState: null,
        nextState: null,
        daysInState: null,
        avgDaysInCurrentPhase: null,
        missingBlockingCount: 0,
      }),
    ).toEqual([])
  })

  it('arma las tres columnas con sus pasos 1-based', () => {
    const cols = buildPhaseRailColumns({
      steps: STEPS,
      currentState: STEPS[2]!.state,
      nextState: STEPS[3]!.state,
      daysInState: 6,
      avgDaysInCurrentPhase: 4,
      missingBlockingCount: 2,
    })

    expect(cols.map((c) => c.key)).toEqual(['anterior', 'actual', 'sigue'])
    expect(cols[0]).toMatchObject({
      state: STEPS[1]!.state,
      step: 2,
      totalSteps: 4,
      meta: 'Cerrada el 09 ago 2026.',
    })
    expect(cols[1]).toMatchObject({
      state: STEPS[2]!.state,
      step: 3,
      totalSteps: 4,
      meta: '6 d · lo normal acá son 4.',
    })
    expect(cols[2]).toMatchObject({
      state: STEPS[3]!.state,
      step: 4,
      totalSteps: 4,
      meta: 'Falta 2 documentos que frenan la salida.',
      blocked: true,
    })
  })

  it('singular en "sigue" con un solo documento faltante', () => {
    const cols = buildPhaseRailColumns({
      steps: STEPS,
      currentState: STEPS[2]!.state,
      nextState: STEPS[3]!.state,
      daysInState: 1,
      avgDaysInCurrentPhase: null,
      missingBlockingCount: 1,
    })
    expect(cols[2]?.meta).toBe('Falta 1 documento que frena la salida.')
  })

  it('sin destino: "sigue" lo dice, no lista un documento inventado', () => {
    const cols = buildPhaseRailColumns({
      steps: STEPS,
      currentState: STEPS[2]!.state,
      nextState: null,
      daysInState: 6,
      avgDaysInCurrentPhase: null,
      missingBlockingCount: 0,
    })
    expect(cols[2]).toMatchObject({
      state: null,
      step: null,
      meta: 'No hay una fase siguiente configurada en la cadena.',
    })
  })

  it('sin fase anterior (primera de la cadena), "antes" queda vacía', () => {
    const cols = buildPhaseRailColumns({
      steps: [step('patio-usa', 'en_curso'), step('embarcado', 'sin_registro')],
      currentState: STEPS[0]!.state,
      nextState: STEPS[1]!.state,
      daysInState: 2,
      avgDaysInCurrentPhase: null,
      missingBlockingCount: 0,
    })
    expect(cols[0]).toMatchObject({
      state: null,
      step: null,
      meta: 'Todavía no hay una fase anterior en la cadena.',
    })
  })

  it('sin días en la fase actual, no inventa un número', () => {
    const cols = buildPhaseRailColumns({
      steps: STEPS,
      currentState: STEPS[2]!.state,
      nextState: STEPS[3]!.state,
      daysInState: null,
      avgDaysInCurrentPhase: 4,
      missingBlockingCount: 0,
    })
    expect(cols[1]?.meta).toBe('Sin fecha de entrada registrada.')
  })

  it('sin requisitos pendientes en el destino, lo dice sin alarma', () => {
    const cols = buildPhaseRailColumns({
      steps: STEPS,
      currentState: STEPS[2]!.state,
      nextState: STEPS[3]!.state,
      daysInState: 6,
      avgDaysInCurrentPhase: null,
      missingBlockingCount: 0,
    })
    expect(cols[2]?.meta).toBe('Sin requisitos pendientes.')
    expect(cols[2]?.blocked).toBe(false)
  })
})
