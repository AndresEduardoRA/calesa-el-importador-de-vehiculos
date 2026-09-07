import { describe, expect, it } from 'vitest'
import type { VehicleState } from '@/types/database'
import { nextBoardPhase } from './next-phase'

function state(
  id: string,
  sortOrder: number,
  overrides: Partial<VehicleState> = {},
): VehicleState {
  return {
    id,
    name: id,
    description: null,
    color: '#000000',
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

const patioUsa = state('patio-usa', 34)
const embarcado = state('embarcado', 36)
const puerto = state('puerto', 38)
const enPatio = state('en-patio', 80)
const alistamiento = state('alistamiento', 85)
const jubilado = state('jubilado', 40, { is_active: false })

const BOARD = [patioUsa, embarcado, puerto, enPatio, alistamiento, jubilado]

const tr = (entries: [string, string[]][]) =>
  new Map(entries.map(([from, to]) => [from, new Set(to)]))

describe('nextBoardPhase', () => {
  it('elige la fase alcanzable con el menor sort_order mayor al actual', () => {
    const next = nextBoardPhase(
      'patio-usa',
      BOARD,
      tr([['patio-usa', ['embarcado', 'puerto']]]),
    )
    expect(next?.id).toBe('embarcado')
  })

  it('con 6 salidas elige la siguiente de la cadena, no una cualquiera', () => {
    // «En patio» es el caso real que motiva la regla: su grafo no es una
    // línea, y sin criterio "avanzar" sería ambiguo.
    const next = nextBoardPhase(
      'en-patio',
      BOARD,
      tr([['en-patio', ['alistamiento', 'patio-usa', 'embarcado', 'puerto']]]),
    )
    expect(next?.id).toBe('alistamiento')
  })

  it('nunca retrocede: si todas las salidas son anteriores, no hay destino', () => {
    const next = nextBoardPhase(
      'puerto',
      BOARD,
      tr([['puerto', ['patio-usa', 'embarcado']]]),
    )
    expect(next).toBeNull()
  })

  it('ignora los destinos jubilados', () => {
    // `change_vehicle_state()` rechaza un destino con `is_active = false`;
    // ofrecerlo sería prometer un salto que el servidor no acepta.
    const next = nextBoardPhase(
      'embarcado',
      BOARD,
      tr([['embarcado', ['jubilado']]]),
    )
    expect(next).toBeNull()
  })

  it('sin transición configurada no hay destino (no es lo mismo que bloqueado)', () => {
    expect(nextBoardPhase('alistamiento', BOARD, tr([]))).toBeNull()
  })

  it('un vehículo en fase jubilada no tiene camino feliz', () => {
    expect(
      nextBoardPhase('jubilado', BOARD, tr([['jubilado', ['en-patio']]])),
    ).toBeNull()
  })

  it('desempata por id cuando dos fases comparten sort_order', () => {
    // El SQL de `logistics_chain_summary` ordena por `sort_order, id`: las dos
    // puntas tienen que elegir la misma o el conteo del encabezado deja de
    // cerrar con lo que muestran las filas.
    const a = state('aaa', 36)
    const b = state('bbb', 36)
    const next = nextBoardPhase(
      'patio-usa',
      [patioUsa, b, a],
      tr([['patio-usa', ['bbb', 'aaa']]]),
    )
    expect(next?.id).toBe('aaa')
  })
})
