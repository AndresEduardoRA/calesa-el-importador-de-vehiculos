import { describe, expect, it } from 'vitest'
import { fmtDate } from '@/lib/dates'
import {
  buildWaitEntries,
  classifyWaits,
  type EntityWaitRow,
} from './entity-waits'

/**
 * El panel de esperas de la ficha (H10): la base manda las filas ya evaluadas —`vehicle_wait_status`,
 * `china_unit_wait_status`— y acá sólo se clasifican y se ponen en una frase. Lo que se mide es la
 * clase de cada fila, el texto de cada una (el que busca el e2e) y el orden.
 */

let seq = 0

/** Una fila por defecto: una espera bloqueante que frena (0 de 2) de una fase que la entidad no pisó. */
function row(overrides: Partial<EntityWaitRow> = {}): EntityWaitRow {
  seq += 1
  return {
    requirement_id: `req-${seq}`,
    state_id: 'state-1',
    state_name: 'Chapería finalizada',
    wait_state_id: 'ps-1',
    wait_state_name: 'Instalado',
    is_blocking: true,
    reached: 'pending',
    applies: true,
    reason: null,
    total: 2,
    arrived: 0,
    ended: 0,
    pending: 2,
    label: 'Repuestos en «Instalado» (llegaron 0 de 2)',
    closed_at: null,
    closed_by_name: null,
    stock_count: 0,
    event_at: null,
    event_by_name: null,
    ...overrides,
  }
}

describe('classifyWaits — la clase de cada fila', () => {
  it('sin filas, sin entradas', () => {
    expect(classifyWaits([])).toEqual([])
  })

  it('aplica, bloquea y faltan repuestos → «blocks», con el motivo redactado por la base', () => {
    const [entry] = classifyWaits([row({ requirement_id: 'r1' })])
    expect(entry).toEqual({
      id: 'r1',
      kind: 'blocks',
      title: 'Para entrar a «Chapería finalizada»',
      detail: 'Frena: Repuestos en «Instalado» (llegaron 0 de 2).',
    })
  })

  it('«blocks» sin etiqueta (no debería pasar) la arma con los números, sin romper', () => {
    const [entry] = classifyWaits([row({ label: null })])
    expect(entry?.detail).toBe(
      'Frena: Repuestos en «Instalado» (llegaron 0 de 2).',
    )
  })

  it('aplica, bloquea y no falta ninguno → «met»', () => {
    const [entry] = classifyWaits([
      row({
        arrived: 2,
        pending: 0,
        label: 'Repuestos en «Instalado» (2 de 2)',
      }),
    ])
    expect(entry?.kind).toBe('met')
    expect(entry?.title).toBe('Para entrar a «Chapería finalizada»')
    expect(entry?.detail).toBe('Se cumple: llegaron 2 de 2.')
  })

  it('aplica pero sólo avisa → «warns», falten o no repuestos', () => {
    const [faltan] = classifyWaits([row({ is_blocking: false })])
    expect(faltan?.kind).toBe('warns')
    expect(faltan?.detail).toBe('Sólo avisa, no frena: llegaron 0 de 2.')

    const [completos] = classifyWaits([
      row({ is_blocking: false, arrived: 2, pending: 0 }),
    ])
    expect(completos?.kind).toBe('warns')
    expect(completos?.detail).toBe('Sólo avisa, no frena: llegaron 2 de 2.')
  })

  it('no aplica → «not-applicable», aunque sea bloqueante', () => {
    const [entry] = classifyWaits([
      row({ applies: false, reason: 'no_project', label: null }),
    ])
    expect(entry?.kind).toBe('not-applicable')
    expect(entry?.title).toBe('Para entrar a «Chapería finalizada»')
  })

  it('la entidad ya llegó a la fase → «late-pending», con su propio título y sin decir que frena', () => {
    const [entry] = classifyWaits([
      row({ reached: 'arrived', arrived: 1, pending: 1, total: 2 }),
    ])
    expect(entry?.kind).toBe('late-pending')
    expect(entry?.title).toBe(
      '«Chapería finalizada» espera repuestos en «Instalado»',
    )
    expect(entry?.detail).toBe(
      'Hoy faltan 1 de 2 (llegaron 1): se agregó o volvió un repuesto que todavía no llegó. No lo frena: la espera se evalúa al entrar a la fase, y esta entidad ya está o pasó por ahí.',
    )
  })

  it('la entidad ya pasó la fase → también «late-pending»', () => {
    const [entry] = classifyWaits([
      row({ reached: 'passed', total: 3, arrived: 0, pending: 3 }),
    ])
    expect(entry?.kind).toBe('late-pending')
    expect(entry?.detail).toContain('Hoy faltan 3 de 3 (llegaron 0)')
  })

  it('lo que la entidad ya pisó manda sobre el resto: no se vuelve «blocks»', () => {
    const entries = classifyWaits([
      row({ reached: 'passed', is_blocking: true, applies: true, pending: 1 }),
    ])
    expect(entries.map((e) => e.kind)).toEqual(['late-pending'])
  })
})

describe('classifyWaits — por qué no aplica', () => {
  const base = { applies: false, label: null, pending: 0, total: 0 }

  it('proyecto cerrado: la fecha y quién, si la bitácora lo guardó', () => {
    const closedAt = '2026-10-05T14:30:00+00:00'
    const [con] = classifyWaits([
      row({
        ...base,
        reason: 'closed',
        closed_at: closedAt,
        closed_by_name: 'Ana Pérez',
      }),
    ])
    expect(con?.kind).toBe('not-applicable')
    expect(con?.detail).toBe(
      `No aplica: el proyecto de repuestos se cerró el ${fmtDate(closedAt)} por Ana Pérez.`,
    )

    const [sin] = classifyWaits([
      row({ ...base, reason: 'closed', closed_at: closedAt }),
    ])
    expect(sin?.detail).toBe(
      `No aplica: el proyecto de repuestos se cerró el ${fmtDate(closedAt)}.`,
    )
  })

  it('proyecto cerrado sin fecha (no debería pasar): no inventa una', () => {
    const [entry] = classifyWaits([row({ ...base, reason: 'closed' })])
    expect(entry?.detail).toBe('No aplica: el proyecto de repuestos se cerró.')
  })

  it('repuestos a stock: el último, cuándo y quién', () => {
    const eventAt = '2026-09-30T20:00:00+00:00'
    const [con] = classifyWaits([
      row({
        ...base,
        reason: 'all_stock',
        stock_count: 2,
        event_at: eventAt,
        event_by_name: 'Luis Rojas',
      }),
    ])
    expect(con?.detail).toBe(
      `No aplica: sus repuestos pasaron a stock (el último el ${fmtDate(eventAt)} por Luis Rojas); ya no espera a nadie.`,
    )

    const [sin] = classifyWaits([
      row({ ...base, reason: 'all_stock', stock_count: 2, event_at: eventAt }),
    ])
    expect(sin?.detail).toBe(
      `No aplica: sus repuestos pasaron a stock (el último el ${fmtDate(eventAt)}); ya no espera a nadie.`,
    )
  })

  it('repuestos a stock sin fecha ni persona: la frase se acorta sin paréntesis vacíos', () => {
    const [entry] = classifyWaits([
      row({ ...base, reason: 'all_stock', stock_count: 2 }),
    ])
    expect(entry?.detail).toBe(
      'No aplica: sus repuestos pasaron a stock; ya no espera a nadie.',
    )
  })

  it('sin proyecto', () => {
    const [entry] = classifyWaits([row({ ...base, reason: 'no_project' })])
    expect(entry?.detail).toBe('No aplica: no tiene proyecto de repuestos.')
  })

  it('sin repuestos en curso', () => {
    const [entry] = classifyWaits([row({ ...base, reason: 'no_parts' })])
    expect(entry?.detail).toBe(
      'No aplica: su proyecto de repuestos todavía no tiene repuestos en curso.',
    )
  })

  it('un motivo desconocido (o ausente) no rompe: cae a «No aplica.»', () => {
    const [raro] = classifyWaits([row({ ...base, reason: 'otra_cosa' })])
    expect(raro?.detail).toBe('No aplica.')
    const [nulo] = classifyWaits([row({ ...base, reason: null })])
    expect(nulo?.kind).toBe('not-applicable')
    expect(nulo?.detail).toBe('No aplica.')
  })
})

describe('classifyWaits — el orden', () => {
  it('frena, ya-no-frena-pero-faltan, avisa, no aplica, cumplida; y dentro de cada clase, el orden de la base', () => {
    const rows = [
      row({ requirement_id: 'met-1', arrived: 2, pending: 0 }),
      row({ requirement_id: 'na-1', applies: false, reason: 'closed' }),
      row({ requirement_id: 'warn-1', is_blocking: false }),
      row({ requirement_id: 'late-1', reached: 'arrived' }),
      row({ requirement_id: 'block-1' }),
      row({ requirement_id: 'na-2', applies: false, reason: 'no_project' }),
      row({ requirement_id: 'block-2' }),
      row({ requirement_id: 'met-2', arrived: 2, pending: 0 }),
      row({ requirement_id: 'late-2', reached: 'passed' }),
    ]
    expect(classifyWaits(rows).map((e) => e.id)).toEqual([
      'block-1',
      'block-2',
      'late-1',
      'late-2',
      'warn-1',
      'na-1',
      'na-2',
      'met-1',
      'met-2',
    ])
  })

  it('no muta las filas que recibe', () => {
    const rows = [
      row({ requirement_id: 'a', arrived: 2, pending: 0 }),
      row({ requirement_id: 'b' }),
    ]
    classifyWaits(rows)
    expect(rows.map((r) => r.requirement_id)).toEqual(['a', 'b'])
  })
})

describe('buildWaitEntries — sólo lo que cambia el cuadro', () => {
  it('lo que frena y el D7 se muestran', () => {
    const entries = buildWaitEntries([
      row({ requirement_id: 'f' }),
      row({ requirement_id: 'd7', reached: 'passed', pending: 1, total: 1 }),
    ])
    expect(entries.map((e) => [e.id, e.kind])).toEqual([
      ['f', 'blocks'],
      ['d7', 'late-pending'],
    ])
  })

  it('el «no aplica» de una espera bloqueante por cierre o por stock se explica', () => {
    const entries = buildWaitEntries([
      row({
        requirement_id: 'c',
        applies: false,
        reason: 'closed',
        label: null,
      }),
      row({
        requirement_id: 's',
        applies: false,
        reason: 'all_stock',
        label: null,
      }),
    ])
    expect(entries.map((e) => [e.id, e.kind])).toEqual([
      ['c', 'not-applicable'],
      ['s', 'not-applicable'],
    ])
  })

  it('«sin proyecto» y «sin repuestos» son la entidad que nunca tuvo qué esperar: no se muestran', () => {
    expect(
      buildWaitEntries([
        row({ applies: false, reason: 'no_project', label: null }),
        row({ applies: false, reason: 'no_parts', label: null }),
        row({ applies: false, reason: null, label: null }),
      ]),
    ).toEqual([])
  })

  it('una espera que sólo avisa no se muestra, ni aplicando ni cerrada: no frenaba', () => {
    expect(
      buildWaitEntries([
        row({ is_blocking: false }),
        row({
          is_blocking: false,
          applies: false,
          reason: 'closed',
          label: null,
        }),
        row({
          is_blocking: false,
          applies: false,
          reason: 'all_stock',
          label: null,
        }),
      ]),
    ).toEqual([])
  })

  it('lo ya cumplido no se muestra: una ficha con esperas por todas partes se ve igual que sin ellas', () => {
    expect(
      buildWaitEntries([
        row({ arrived: 2, pending: 0 }),
        row({ arrived: 1, pending: 0, total: 1, ended: 0 }),
      ]),
    ).toEqual([])
  })

  it('mezcladas, conservan el orden y sólo quedan las que informan', () => {
    const entries = buildWaitEntries([
      row({ requirement_id: 'met', arrived: 2, pending: 0 }),
      row({
        requirement_id: 'closed',
        applies: false,
        reason: 'closed',
        label: null,
      }),
      row({
        requirement_id: 'none',
        applies: false,
        reason: 'no_project',
        label: null,
      }),
      row({ requirement_id: 'blocks' }),
      row({ requirement_id: 'warns', is_blocking: false }),
    ])
    expect(entries.map((e) => e.id)).toEqual(['blocks', 'closed'])
  })
})
