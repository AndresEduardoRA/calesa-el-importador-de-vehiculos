import { describe, expect, it } from 'vitest'

import {
  expectedListVersion,
  reorderToSlots,
  type ReorderableState,
} from './state-reorder'

/**
 * Las fases reales de la cadena, con los números que de verdad tienen en la
 * base. Importa que no sean 0,1,2…: el caso interesante es justamente que los
 * huecos son irregulares (10, 20, 30, 32, 34, 36) y que hay filas de OTROS
 * grupos intercaladas entre ellos (35 «Subasta perdida», 40/50/60 jubilados)
 * que el arrastre no puede tocar.
 */
const CADENA: ReorderableState[] = [
  { id: 'a', sort_order: 10, updated_at: '2026-09-01T10:00:00+00:00' },
  { id: 'b', sort_order: 20, updated_at: '2026-09-02T10:00:00+00:00' },
  { id: 'c', sort_order: 30, updated_at: '2026-09-03T10:00:00+00:00' },
  { id: 'd', sort_order: 32, updated_at: '2026-09-04T10:00:00+00:00' },
  { id: 'e', sort_order: 34, updated_at: '2026-09-05T10:00:00+00:00' },
  { id: 'f', sort_order: 36, updated_at: '2026-09-06T10:00:00+00:00' },
]

function ids(rows: readonly ReorderableState[]): string[] {
  return rows.map((r) => r.id)
}

/** El orden resultante completo, como lo vería la pantalla tras el arrastre. */
function applied(
  rows: readonly ReorderableState[],
  orderedIds: readonly string[],
): { id: string; sortOrder: number }[] {
  const result = reorderToSlots(rows, orderedIds)
  if (!result.ok) {
    throw new Error(`Se esperaba un reordenamiento válido: ${result.error}`)
  }
  const changed = new Map(result.changes.map((c) => [c.id, c.sortOrder]))
  return rows
    .map((r) => ({ id: r.id, sortOrder: changed.get(r.id) ?? r.sort_order }))
    .sort((a, b) => a.sortOrder - b.sortOrder)
}

describe('reorderToSlots: el orden resultante', () => {
  it('mover la última al frente rota los huecos, no los renumera', () => {
    // f (36) al frente: cada fase toma el hueco de la que tenía adelante.
    expect(applied(CADENA, ['f', 'a', 'b', 'c', 'd', 'e'])).toEqual([
      { id: 'f', sortOrder: 10 },
      { id: 'a', sortOrder: 20 },
      { id: 'b', sortOrder: 30 },
      { id: 'c', sortOrder: 32 },
      { id: 'd', sortOrder: 34 },
      { id: 'e', sortOrder: 36 },
    ])
  })

  it('el conjunto de números que quedan ocupados es EXACTAMENTE el de antes', () => {
    // Es la propiedad que hace seguro al reordenamiento: una permutación no
    // inventa números, así que no puede pisar el 35 de «Subasta perdida» ni el
    // 999 de «Cancelado», ni crear un empate que no existiera ya.
    const after = applied(CADENA, ['c', 'f', 'a', 'e', 'b', 'd'])
    expect(after.map((r) => r.sortOrder)).toEqual(
      CADENA.map((r) => r.sort_order),
    )
  })

  it('NO renumera a 0,1,2…', () => {
    const after = applied(CADENA, ['b', 'a', 'c', 'd', 'e', 'f'])
    expect(after.map((r) => r.sortOrder)).not.toEqual([0, 1, 2, 3, 4, 5])
    expect(after[0]?.sortOrder).toBe(10)
  })

  it('devuelve sólo las filas que cambian', () => {
    // Intercambiar a y b toca dos filas; las otras cuatro no se escriben.
    const result = reorderToSlots(CADENA, ['b', 'a', 'c', 'd', 'e', 'f'])
    expect(result.ok && result.changes).toEqual([
      { id: 'b', sortOrder: 10 },
      { id: 'a', sortOrder: 20 },
    ])
  })

  it('soltar en el mismo lugar no es un cambio', () => {
    const result = reorderToSlots(CADENA, ids(CADENA))
    expect(result.ok && result.changes).toEqual([])
  })

  it('una lista de menos de dos ids es un no-op', () => {
    expect(reorderToSlots(CADENA, ['a'])).toEqual({ ok: true, changes: [] })
    expect(reorderToSlots(CADENA, [])).toEqual({ ok: true, changes: [] })
  })
})

describe('reorderToSlots: una lista incompleta es el caso NORMAL', () => {
  it('reordenar un subconjunto sólo mueve los huecos de ese subconjunto', () => {
    // Se arrastra dentro de un grupo: la pantalla nunca manda las 24 fases.
    const result = reorderToSlots(CADENA, ['a', 'c', 'b'])
    expect(result.ok && result.changes).toEqual([
      { id: 'c', sortOrder: 20 },
      { id: 'b', sortOrder: 30 },
    ])
  })

  it('las fases que no entran en la lista no se tocan', () => {
    const result = reorderToSlots(CADENA, ['e', 'd'])
    const movidos = result.ok ? result.changes.map((c) => c.id) : []
    expect(movidos).not.toContain('a')
    expect(movidos).not.toContain('f')
  })
})

describe('reorderToSlots: listas inválidas', () => {
  it('rechaza ids repetidos', () => {
    const result = reorderToSlots(CADENA, ['a', 'b', 'a'])
    expect(result).toEqual({
      ok: false,
      error: 'La lista de fases a reordenar tiene ids repetidos.',
    })
  })

  it('rechaza un id que no está en la lista mostrada, nombrándolo', () => {
    // El equivalente del 23503 de la RPC: un id de otra tabla, o de una fase
    // que ya no existe.
    const result = reorderToSlots(CADENA, ['a', 'zzz'])
    expect(result).toEqual({ ok: false, error: 'La fase zzz no existe.' })
  })
})

describe('reorderToSlots: empates preexistentes', () => {
  it('un empate se conserva, no se inventa un número intermedio', () => {
    // Inventar un valor para desempatar podría pisar el de una fase que nadie
    // arrastró. El empate lo denuncia la franja «Revisar» y se arregla con el
    // campo numérico «Orden» del inspector.
    const empatadas: ReorderableState[] = [
      { id: 'x', sort_order: 10, updated_at: '2026-09-01T10:00:00+00:00' },
      { id: 'y', sort_order: 10, updated_at: '2026-09-01T10:00:00+00:00' },
      { id: 'z', sort_order: 30, updated_at: '2026-09-01T10:00:00+00:00' },
    ]
    const after = applied(empatadas, ['z', 'x', 'y'])
    expect(after.map((r) => r.sortOrder).sort((a, b) => a - b)).toEqual([
      10, 10, 30,
    ])
  })
})

describe('expectedListVersion', () => {
  it('es el updated_at más nuevo de las filas que se reordenan', () => {
    expect(expectedListVersion(CADENA)).toBe('2026-09-06T10:00:00+00:00')
  })

  it('compara por instante, no por texto', () => {
    // El mismo instante escrito con dos offsets: el más nuevo es el de las
    // 12:00-04:00 (16:00Z), aunque como string ordene antes.
    const rows: ReorderableState[] = [
      { id: 'a', sort_order: 1, updated_at: '2026-09-06T15:00:00+00:00' },
      { id: 'b', sort_order: 2, updated_at: '2026-09-06T12:00:00-04:00' },
    ]
    expect(expectedListVersion(rows)).toBe('2026-09-06T12:00:00-04:00')
  })

  it('una lista vacía no tiene versión que exigir', () => {
    expect(expectedListVersion([])).toBeUndefined()
  })
})
