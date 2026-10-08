import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { LogisticsStep, LogisticsStepStatus } from './stepper-status'
import {
  bitacoraTileSummary,
  documentsTileSummary,
  plataTileSummary,
  relationsTileSummary,
} from './vehicle-drawers'

function state(id: string, sortOrder: number): VehicleState {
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
    counts_as_parts_arrival: false,
    allows_container_assignment: true,
    allows_customs_declaration: true,
  } as VehicleState
}

function step(
  id: string,
  sortOrder: number,
  status: LogisticsStepStatus,
): LogisticsStep {
  return {
    state: state(id, sortOrder),
    status,
    completedAt: null,
    blockedReason: null,
  }
}

/** Un documento de la carátula: su estado, su tipo y su vencimiento (paso 4). */
function doc(
  status: string,
  documentTypeId = 'x',
  expiresOn: string | null = null,
) {
  return { status, document_type_id: documentTypeId, expires_on: expiresOn }
}

describe('documentsTileSummary', () => {
  const STEPS = [
    step('a', 30, 'completo'),
    step('b', 32, 'en_curso'),
    step('c', 34, 'sin_registro'),
  ]

  it('cuenta aprobados hasta la fase actual, ignora los de fases posteriores', () => {
    const out = documentsTileSummary({
      requirementsByState: {
        a: [
          {
            documentTypeId: 'x1',
            documentTypeName: 'X1',
            isBlocking: true,
            minFiles: 1,
            maxFiles: 1,
          },
        ],
        b: [
          {
            documentTypeId: 'x2',
            documentTypeName: 'X2',
            isBlocking: true,
            minFiles: 1,
            maxFiles: 1,
          },
        ],
        c: [
          {
            documentTypeId: 'x3',
            documentTypeName: 'X3',
            isBlocking: true,
            minFiles: 1,
            maxFiles: 1,
          },
        ],
      },
      approvedCounts: new Map([
        ['x1', 1],
        ['x2', 1],
      ]),
      steps: STEPS,
      currentState: STEPS[1]!.state,
      documents: [doc('approved', 'x1'), doc('approved', 'x2')],
    })
    // x1 y x2 (hasta la actual) están aprobados; x3 (posterior) no cuenta.
    expect(out.value).toBe('2 de 2')
  })

  it('sin nada esperado hasta la actual, "—" en vez de 0 de 0', () => {
    const out = documentsTileSummary({
      requirementsByState: {},
      approvedCounts: new Map(),
      steps: STEPS,
      currentState: STEPS[1]!.state,
      documents: [],
    })
    expect(out.value).toBe('—')
  })

  it('sin fase actual (fuera de la cadena), también "—"', () => {
    const out = documentsTileSummary({
      requirementsByState: {
        a: [
          {
            documentTypeId: 'x1',
            documentTypeName: 'X1',
            isBlocking: true,
            minFiles: 1,
            maxFiles: 1,
          },
        ],
      },
      approvedCounts: new Map(),
      steps: STEPS,
      currentState: null,
      documents: [],
    })
    expect(out.value).toBe('—')
  })

  it('el hint cuenta los "uploaded", no los aprobados ni rechazados', () => {
    const out = documentsTileSummary({
      requirementsByState: {},
      approvedCounts: new Map(),
      steps: STEPS,
      currentState: null,
      documents: [
        doc('uploaded'),
        doc('uploaded'),
        doc('approved'),
        doc('rejected'),
      ],
    })
    expect(out.hint).toBe('2 por revisar')
  })

  it('paso 4: suma «· 1 vencido» por tipo aprobado que venció sin un reemplazo vigente', () => {
    const base = {
      requirementsByState: {},
      approvedCounts: new Map<string, number>(),
      steps: STEPS,
      currentState: null,
    }
    expect(
      documentsTileSummary({
        ...base,
        documents: [
          doc('approved', 'seguro', '2020-01-01'),
          doc('approved', 'seguro', '2019-01-01'),
          doc('uploaded', 'permiso'),
        ],
      }).hint,
    ).toBe('1 por revisar · 1 vencido')
    expect(
      documentsTileSummary({
        ...base,
        documents: [
          doc('approved', 'seguro', '2020-01-01'),
          doc('approved', 'sat', '2020-01-01'),
        ],
      }).hint,
    ).toBe('0 por revisar · 2 vencidos')
    // Con un reemplazo vigente (o sin fecha), el tipo no está vencido.
    expect(
      documentsTileSummary({
        ...base,
        documents: [
          doc('approved', 'seguro', '2020-01-01'),
          doc('approved', 'seguro', null),
        ],
      }).hint,
    ).toBe('0 por revisar')
  })

  it('con mín. 2 y un solo aprobado cuenta 1 de 2, igual que el checklist', () => {
    const requirementsByState = {
      a: [
        {
          documentTypeId: 'x1',
          documentTypeName: 'X1',
          isBlocking: true,
          minFiles: 2,
          maxFiles: 4,
        },
      ],
    }
    const out = documentsTileSummary({
      requirementsByState,
      approvedCounts: new Map([['x1', 1]]),
      steps: STEPS,
      currentState: STEPS[0]!.state,
      documents: [doc('approved', 'x1'), doc('uploaded', 'x1')],
    })
    expect(out.value).toBe('1 de 2')
    expect(out.hint).toBe('1 por revisar')
  })
})

describe('plataTileSummary', () => {
  it('con margen: gastado de presupuestado · margen', () => {
    const out = plataTileSummary({
      expensesTotalUsd: 4819,
      margin: { quotedTotalUsd: 5240, marginUsd: 23665 },
    })
    expect(out.value).toBe('$4,819 de $5,240')
    expect(out.hint).toBe('margen $23,665')
  })

  it('sin permiso (margin null): solo lo gastado, sin margen ni presupuesto', () => {
    const out = plataTileSummary({ expensesTotalUsd: 4819, margin: null })
    expect(out.value).toBe('$4,819')
    expect(out.hint).toBe('')
  })

  it('con permiso pero sin cotización activa: quotedTotalUsd/marginUsd en null, mismo trato que sin permiso', () => {
    const out = plataTileSummary({
      expensesTotalUsd: 4819,
      margin: { quotedTotalUsd: null, marginUsd: null },
    })
    expect(out.value).toBe('$4,819')
    expect(out.hint).toBe('')
  })

  it('con chapería: suma «Chapería 30 %» al margen, sin «de umbral» (paso 2)', () => {
    const out = plataTileSummary({
      expensesTotalUsd: 4819,
      margin: { quotedTotalUsd: 5240, marginUsd: 23665 },
      bodyworkHint: 'Chapería 30 %',
    })
    expect(out.hint).toBe('margen $23,665 · Chapería 30 %')
  })

  it('con chapería y sin margen: sólo la chapería', () => {
    const out = plataTileSummary({
      expensesTotalUsd: 4819,
      margin: null,
      bodyworkHint: 'Chapería 30 %',
    })
    expect(out.hint).toBe('Chapería 30 %')
  })
})

describe('relationsTileSummary', () => {
  it('describe solo la relación comercial', () => {
    expect(relationsTileSummary()).toEqual({
      value: 'Ficha comercial',
      hint: 'Cliente y cotizaciones',
    })
  })
})

describe('bitacoraTileSummary', () => {
  it('pasos, días acumulados y fecha del último movimiento', () => {
    const out = bitacoraTileSummary({
      history: [
        { changed_at: '2026-09-03T18:00:00Z' },
        { changed_at: '2026-08-28T18:00:00Z' },
      ],
      elapsedDays: 41,
    })
    expect(out.value).toBe('2 pasos')
    expect(out.hint).toBe('41 d de recorrido · último el 03 sep')
  })

  it('singular con un solo paso', () => {
    const out = bitacoraTileSummary({
      history: [{ changed_at: '2026-09-03T18:00:00Z' }],
      elapsedDays: 0,
    })
    expect(out.value).toBe('1 paso')
  })

  it('sin historial, ni pasos ni recorrido inventado', () => {
    const out = bitacoraTileSummary({ history: [], elapsedDays: null })
    expect(out.value).toBe('0 pasos')
    expect(out.hint).toBe('Sin movimientos registrados')
  })

  it('cuenta las notas del bloc (sueltas y de fase) además de lo de siempre', () => {
    const out = bitacoraTileSummary({
      history: [{ changed_at: '2026-09-03T18:00:00Z' }],
      elapsedDays: 3,
      notesCount: 4,
    })
    expect(out.value).toBe('1 paso')
    expect(out.hint).toBe('3 d de recorrido · último el 03 sep · 4 notas')
  })

  it('singular con una nota, y «0 notas» cuando hay pasos pero ninguna nota', () => {
    const history = [{ changed_at: '2026-09-03T18:00:00Z' }]
    expect(
      bitacoraTileSummary({ history, elapsedDays: null, notesCount: 1 }).hint,
    ).toBe('último el 03 sep · 1 nota')
    expect(
      bitacoraTileSummary({ history, elapsedDays: null, notesCount: 0 }).hint,
    ).toBe('último el 03 sep · 0 notas')
  })

  it('sin pasos pero con notas, la carátula dice cuántas', () => {
    const out = bitacoraTileSummary({
      history: [],
      elapsedDays: null,
      notesCount: 2,
    })
    expect(out.value).toBe('0 pasos')
    expect(out.hint).toBe('2 notas')
  })

  it('sin pasos y sin notas no escribe «0 notas»: dice que no hay nada', () => {
    const out = bitacoraTileSummary({
      history: [],
      elapsedDays: null,
      notesCount: 0,
    })
    expect(out.hint).toBe('Sin movimientos registrados')
  })

  it('sin notesCount (una pantalla que no monta el bloc) queda como era', () => {
    const out = bitacoraTileSummary({
      history: [{ changed_at: '2026-09-03T18:00:00Z' }],
      elapsedDays: 3,
    })
    expect(out.hint).toBe('3 d de recorrido · último el 03 sep')
  })
})
