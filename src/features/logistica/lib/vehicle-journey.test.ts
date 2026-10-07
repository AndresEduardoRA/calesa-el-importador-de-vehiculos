import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { LogisticsStep, LogisticsStepStatus } from './stepper-status'
import {
  chainStanding,
  journeyElapsedDays,
  previousCompletedStep,
  remainingSteps,
  splitPhaseRequirements,
} from './vehicle-journey'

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
  return {
    state: state(id, 30),
    status,
    completedAt,
    blockedReason: null,
  }
}

const NOW = new Date('2026-09-07T12:00:00Z').getTime()

describe('journeyElapsedDays', () => {
  const chain = new Set(['patio-usa', 'embarcado'])

  it('cuenta desde la PRIMERA entrada a una fase de la cadena', () => {
    const days = journeyElapsedDays(
      [
        { to_state_id: 'embarcado', changed_at: '2026-09-05T12:00:00Z' },
        { to_state_id: 'patio-usa', changed_at: '2026-08-20T12:00:00Z' },
      ],
      chain,
      NOW,
    )
    expect(days).toBe(18)
  })

  it('ignora el historial anterior a la cadena', () => {
    // "Pendiente de resultado" no es fase logística: tres semanas ahí no son
    // recorrido.
    const days = journeyElapsedDays(
      [
        { to_state_id: 'patio-usa', changed_at: '2026-09-01T12:00:00Z' },
        { to_state_id: 'pendiente', changed_at: '2026-07-01T12:00:00Z' },
      ],
      chain,
      NOW,
    )
    expect(days).toBe(6)
  })

  it('devuelve null cuando el vehículo nunca entró a la cadena', () => {
    expect(
      journeyElapsedDays(
        [{ to_state_id: 'reservado', changed_at: '2026-08-01T12:00:00Z' }],
        chain,
        NOW,
      ),
    ).toBeNull()
  })

  it('devuelve null sin historial', () => {
    expect(journeyElapsedDays([], chain, NOW)).toBeNull()
  })
})

describe('remainingSteps', () => {
  it('cuenta los que vienen después del actual', () => {
    expect(
      remainingSteps([
        step('a', 'completo'),
        step('b', 'en_curso'),
        step('c', 'sin_registro'),
        step('d', 'sin_registro'),
      ]),
    ).toBe(2)
  })

  it('da 0 en la última fase', () => {
    expect(remainingSteps([step('a', 'completo'), step('b', 'en_curso')])).toBe(
      0,
    )
  })

  it('devuelve null sin fase actual — no se inventa por dónde entraría', () => {
    expect(
      remainingSteps([step('a', 'completo'), step('b', 'sin_registro')]),
    ).toBeNull()
  })
})

describe('previousCompletedStep', () => {
  it('encuentra la última fase completa antes de la actual', () => {
    const prev = previousCompletedStep([
      step('a', 'completo', '2026-08-01T00:00:00Z'),
      step('b', 'completo', '2026-08-10T00:00:00Z'),
      step('c', 'en_curso'),
      step('d', 'sin_registro'),
    ])
    expect(prev?.state.id).toBe('b')
  })

  it('salta un bloqueado buscando hacia atrás hasta la última completa', () => {
    // Un vehículo puede haber retrocedido: lo que "Antes" cuenta es de dónde
    // viene en la cadena, no la fila más reciente del historial.
    const prev = previousCompletedStep([
      step('a', 'completo', '2026-08-01T00:00:00Z'),
      step('b', 'bloqueado'),
      step('c', 'en_curso'),
    ])
    expect(prev?.state.id).toBe('a')
  })

  it('null en la primera fase de la cadena — no hay anterior', () => {
    expect(
      previousCompletedStep([step('a', 'en_curso'), step('b', 'sin_registro')]),
    ).toBeNull()
  })

  it('null sin ningún paso en_curso', () => {
    expect(
      previousCompletedStep([step('a', 'completo'), step('b', 'sin_registro')]),
    ).toBeNull()
  })
})

describe('chainStanding', () => {
  it('in_chain para una fase viva del tablero', () => {
    expect(chainStanding(state('patio-usa', 34))).toBe('in_chain')
  })

  it('retired_phase para una fase jubilada que sigue marcada como logística', () => {
    // "En aduana": `is_active = false` + `is_logistics_phase = true`, a
    // propósito — si se reactiva vuelve sola a la cadena (§E.1).
    expect(
      chainStanding(
        state('en-aduana', 50, { is_active: false, is_logistics_phase: true }),
      ),
    ).toBe('retired_phase')
  })

  it('outside para un estado que nunca fue logística', () => {
    expect(
      chainStanding(state('reservado', 90, { is_logistics_phase: false })),
    ).toBe('outside')
  })

  it('outside para un estado final aunque sea logística', () => {
    expect(chainStanding(state('entregado', 95, { is_final: true }))).toBe(
      'outside',
    )
  })

  it('outside sin estado', () => {
    expect(chainStanding(null)).toBe('outside')
  })
})

describe('splitPhaseRequirements', () => {
  const requirements = [
    {
      documentTypeId: 'bl',
      documentTypeName: 'Bill of Lading',
      isBlocking: true,
      minFiles: 1,
      maxFiles: 1,
    },
    {
      documentTypeId: 'pol',
      documentTypeName: 'Póliza',
      isBlocking: false,
      minFiles: 1,
      maxFiles: 1,
    },
    {
      documentTypeId: 'fac',
      documentTypeName: 'Factura',
      isBlocking: true,
      minFiles: 1,
      maxFiles: 1,
    },
  ]

  it('separa lo que frena de lo que solo falta', () => {
    const out = splitPhaseRequirements({
      requirements,
      approvedCounts: new Map([['fac', 1]]),
    })
    expect(out.blocking.map((r) => r.documentTypeId)).toEqual(['bl'])
    expect(out.expected.map((r) => r.documentTypeId)).toEqual(['pol'])
    expect(out.done.map((r) => r.documentTypeId)).toEqual(['fac'])
  })

  it('un aprobado nunca cuenta como faltante, aunque sea bloqueante', () => {
    const out = splitPhaseRequirements({
      requirements,
      approvedCounts: new Map([
        ['bl', 1],
        ['pol', 1],
        ['fac', 1],
      ]),
    })
    expect(out.blocking).toEqual([])
    expect(out.expected).toEqual([])
    expect(out.done).toHaveLength(3)
  })

  it('sin ningún documento, nada cae en done', () => {
    const out = splitPhaseRequirements({
      requirements,
      approvedCounts: new Map<string, number>(),
    })
    expect(out.blocking).toHaveLength(2)
    expect(out.expected).toHaveLength(1)
    expect(out.done).toEqual([])
  })

  it('las 5 fases de G3 son todas esperado: ningún bloqueante que anunciar', () => {
    const out = splitPhaseRequirements({
      requirements: [
        {
          documentTypeId: 'retiro',
          documentTypeName: 'Comprobante de retiro de subasta',
          isBlocking: false,
          minFiles: 1,
          maxFiles: 1,
        },
      ],
      approvedCounts: new Map<string, number>(),
    })
    expect(out.blocking).toEqual([])
    expect(out.expected).toHaveLength(1)
  })

  it('una fase sin requisitos da tres listas vacías', () => {
    const out = splitPhaseRequirements({
      requirements: [],
      approvedCounts: new Map<string, number>(),
    })
    expect(out).toEqual({ blocking: [], expected: [], done: [] })
  })
})
