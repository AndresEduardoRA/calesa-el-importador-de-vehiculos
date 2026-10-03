import { describe, expect, it } from 'vitest'
import {
  buildTimeline,
  dayInLaPaz,
  isStockEvent,
  type TimelineMove,
} from './item-timeline'

const STATES = new Map([
  ['s1', 'COMPRANDO'],
  ['s2', 'RUTA AEREA'],
])
const PROFILES = new Map([
  ['u1', 'Ana'],
  ['u2', 'Beto'],
])

describe('dayInLaPaz', () => {
  it('el día es el de Bolivia (UTC-4), no el de UTC', () => {
    // 01:30 UTC del 6 = 21:30 del 5 en La Paz.
    expect(dayInLaPaz('2026-10-06T01:30:00Z')).toBe('2026-10-05')
    expect(dayInLaPaz('2026-10-06T05:00:00Z')).toBe('2026-10-06')
  })
})

describe('buildTimeline', () => {
  const base = {
    createdAt: '2026-09-01T15:00:00Z',
    createdBy: 'u1',
    stateNames: STATES,
    profileNames: PROFILES,
  }

  it('mezcla transiciones y notas por fecha, lo más nuevo arriba', () => {
    const entries = buildTimeline({
      ...base,
      moves: [
        {
          id: 'm1',
          changedAt: '2026-09-10T15:00:00Z',
          fromStateId: 's1',
          toStateId: 's2',
          note: 'salió el vuelo',
          changedBy: 'u2',
        },
      ],
      notes: [
        {
          id: 'n1',
          body: 'llamé al proveedor',
          happenedOn: '2026-09-15',
          createdAt: '2026-09-16T10:00:00Z',
          createdBy: 'u1',
        },
        {
          id: 'n2',
          body: 'comentario del Excel',
          happenedOn: '2026-08-20',
          createdAt: '2026-09-16T10:05:00Z',
          createdBy: 'u1',
        },
      ],
    })
    expect(entries.map((e) => e.id)).toEqual(['n1', 'm1', 'created', 'n2'])
  })

  it('una nota con fecha anterior al alta cae debajo del alta (así entran los comentarios del Excel)', () => {
    const entries = buildTimeline({
      ...base,
      moves: [],
      notes: [
        {
          id: 'viejo',
          body: 'x',
          happenedOn: '2026-01-01',
          createdAt: '2026-09-20T10:00:00Z',
          createdBy: null,
        },
      ],
    })
    expect(entries.map((e) => e.id)).toEqual(['created', 'viejo'])
  })

  it('resuelve nombres de fase y de autor; sin dato, nulo o «Fase eliminada»', () => {
    const [move] = buildTimeline({
      ...base,
      moves: [
        {
          id: 'm1',
          changedAt: '2026-09-10T15:00:00Z',
          fromStateId: null,
          toStateId: 'borrada',
          note: null,
          changedBy: 'nadie',
        },
      ],
      notes: [],
    }).filter((e) => e.kind === 'move')
    expect(move).toMatchObject({
      kind: 'move',
      fromName: null,
      toName: 'Fase eliminada',
      authorName: null,
    })
  })

  it('el mismo día manda la hora en que se registró', () => {
    const entries = buildTimeline({
      ...base,
      moves: [
        {
          id: 'm1',
          changedAt: '2026-09-10T14:00:00Z',
          fromStateId: 's1',
          toStateId: 's2',
          note: null,
          changedBy: 'u1',
        },
      ],
      notes: [
        {
          id: 'n1',
          body: 'después',
          happenedOn: '2026-09-10',
          createdAt: '2026-09-10T18:00:00Z',
          createdBy: 'u1',
        },
      ],
    })
    expect(entries.slice(0, 2).map((e) => e.id)).toEqual(['n1', 'm1'])
  })

  it('el alta siempre está, también sin movimientos ni notas', () => {
    expect(buildTimeline({ ...base, moves: [], notes: [] })).toHaveLength(1)
  })
})

describe('isStockEvent (B8)', () => {
  const move = (fromName: string | null, toName: string): TimelineMove => ({
    kind: 'move',
    id: 'm',
    date: '2026-10-03',
    at: '2026-10-03T12:00:00Z',
    fromName,
    toName,
    note: 'Pasó a stock: no lo quiso',
    authorName: null,
  })

  it('«Pasó a stock» y «Salió del stock» son filas con la misma fase de origen y destino', () => {
    expect(isStockEvent(move('RUTA AEREA', 'RUTA AEREA'))).toBe(true)
  })

  it('un cambio de fase y la primera entrada al flujo no lo son', () => {
    expect(isStockEvent(move('COMPRANDO', 'RUTA AEREA'))).toBe(false)
    expect(isStockEvent(move(null, 'COMPRANDO'))).toBe(false)
  })
})
