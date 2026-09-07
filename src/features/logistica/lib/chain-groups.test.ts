import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import type { LogisticsVehicleRow } from '../queries/logistics-vehicles-list'
import {
  OUT_OF_CHAIN,
  buildChainGroups,
  buildChainRibbon,
  countChainRows,
  daysBarRatio,
  daysTone,
  mergeChainGroups,
} from './chain-groups'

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

function row(id: string, stateId: string): LogisticsVehicleRow {
  return {
    id,
    lot: id,
    name: id,
    vin: null,
    currentStateId: stateId,
    daysInState: 1,
    pendingDocsCount: 0,
    activeShipmentId: null,
    activeDeclarationId: null,
    activeDeclarationAforo: null,
    advisorName: null,
    docsProgress: { approved: 0, expected: 0 },
  }
}

const patio = state('patio', 34)
const embarcado = state('embarcado', 36)
const jubilado = state('jubilado', 40, { is_active: false })
const STATES = [patio, embarcado, jubilado]

describe('buildChainGroups', () => {
  it('agrupa por fase respetando el orden en que vienen las filas', () => {
    const groups = buildChainGroups({
      rows: [row('a', 'patio'), row('b', 'patio'), row('c', 'embarcado')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 24,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
        {
          stateId: 'embarcado',
          vehicleCount: 4,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: null,
    })
    expect(groups.map((g) => g.key)).toEqual(['patio', 'embarcado'])
    expect(groups[0]!.rows.map((r) => r.id)).toEqual(['a', 'b'])
  })

  it('una fase sin filas NO produce encabezado', () => {
    // §E.2: el cero informa en la cinta, no debajo de una tabla vacía.
    const groups = buildChainGroups({
      rows: [row('a', 'patio')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 1,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
        {
          stateId: 'embarcado',
          vehicleCount: 0,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: null,
    })
    expect(groups).toHaveLength(1)
  })

  it('el conteo del encabezado es el TOTAL de la fase, no el de la página', () => {
    const groups = buildChainGroups({
      rows: [row('a', 'patio')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 24,
          blockedCount: 2,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: null,
    })
    expect(groups[0]!.total).toBe(24)
    expect(groups[0]!.rows).toHaveLength(1)
  })

  it('nunca muestra menos total que filas traídas', () => {
    const groups = buildChainGroups({
      rows: [row('a', 'patio'), row('b', 'patio')],
      states: STATES,
      summary: [],
      bottleneckStateId: null,
    })
    expect(groups[0]!.total).toBe(2)
  })

  it('manda los vehículos en fase jubilada a «Fuera de la cadena»', () => {
    // §E.1: existen en la base y tienen que aparecer, o el total del
    // encabezado deja de cerrar.
    const groups = buildChainGroups({
      rows: [row('a', 'patio'), row('z', 'jubilado')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 1,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
        {
          stateId: null,
          vehicleCount: 1,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: null,
    })
    const out = groups.find((g) => g.key === OUT_OF_CHAIN)
    expect(out?.stateId).toBeNull()
    expect(out?.name).toBe('Fuera de la cadena')
    expect(out?.total).toBe(1)
  })

  it('anota bloqueados y cuello de botella, con texto además de color', () => {
    const groups = buildChainGroups({
      rows: [row('a', 'patio')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 3,
          blockedCount: 2,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: 'patio',
    })
    expect(groups[0]!.notes).toEqual([
      { tone: 'critical', label: '2 no pueden avanzar' },
      { tone: 'warn', label: 'cuello de botella' },
    ])
  })

  it('«Fuera de la cadena» nunca se marca como cuello de botella', () => {
    const groups = buildChainGroups({
      rows: [row('z', 'jubilado')],
      states: STATES,
      summary: [],
      bottleneckStateId: null,
    })
    expect(groups[0]!.notes).toEqual([])
  })
})

describe('mergeChainGroups', () => {
  const base = () =>
    buildChainGroups({
      rows: [row('a', 'patio'), row('b', 'patio')],
      states: STATES,
      summary: [
        {
          stateId: 'patio',
          vehicleCount: 5,
          blockedCount: 0,
          expectedDocs: 0,
          approvedDocs: 0,
        },
      ],
      bottleneckStateId: null,
    })

  it('continúa el grupo abierto en vez de duplicarlo', () => {
    const next = buildChainGroups({
      rows: [row('c', 'patio'), row('d', 'embarcado')],
      states: STATES,
      summary: [],
      bottleneckStateId: null,
    })
    const merged = mergeChainGroups(base(), next)
    expect(merged.map((g) => g.key)).toEqual(['patio', 'embarcado'])
    expect(merged[0]!.rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })

  it('deduplica por id: la paginación por offset puede repetir una fila', () => {
    const next = buildChainGroups({
      rows: [row('b', 'patio'), row('c', 'patio')],
      states: STATES,
      summary: [],
      bottleneckStateId: null,
    })
    const merged = mergeChainGroups(base(), next)
    expect(merged[0]!.rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(countChainRows(merged)).toBe(3)
  })

  it('no muta lo que ya se estaba mostrando', () => {
    const existing = base()
    mergeChainGroups(
      existing,
      buildChainGroups({
        rows: [row('c', 'patio')],
        states: STATES,
        summary: [],
        bottleneckStateId: null,
      }),
    )
    expect(existing[0]!.rows).toHaveLength(2)
  })
})

describe('buildChainRibbon', () => {
  it('devuelve TODAS las fases de tablero, con su cero', () => {
    const ribbon = buildChainRibbon(STATES, [
      {
        stateId: 'patio',
        vehicleCount: 24,
        blockedCount: 2,
        expectedDocs: 0,
        approvedDocs: 0,
      },
    ])
    expect(ribbon.map((p) => [p.stateId, p.count, p.blocked])).toEqual([
      ['patio', 24, 2],
      ['embarcado', 0, 0],
    ])
  })

  it('no incluye las fases jubiladas: la cinta es la cadena viva', () => {
    expect(buildChainRibbon(STATES, []).map((p) => p.stateId)).not.toContain(
      'jubilado',
    )
  })
})

describe('daysBarRatio / daysTone', () => {
  it('normaliza contra el promedio real de la fase (Decisión 5)', () => {
    expect(daysBarRatio(6, 12)).toBe(0.5)
  })

  it('no pasa de 1: una estadía de 40 días sobre un promedio de 6 llena la barra', () => {
    expect(daysBarRatio(40, 6)).toBe(1)
  })

  it('sin promedio no hay barra: null, no cero', () => {
    // Cero afirmaría que la etapa es instantánea.
    expect(daysBarRatio(6, null)).toBeNull()
    expect(daysBarRatio(6, 0)).toBeNull()
  })

  it('los cortes del prototipo, leídos contra el promedio', () => {
    expect(daysTone(null)).toBe('neutral')
    expect(daysTone(0.3)).toBe('neutral')
    expect(daysTone(0.5)).toBe('warn')
    expect(daysTone(0.9)).toBe('critical')
  })
})
