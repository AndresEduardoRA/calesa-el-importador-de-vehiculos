import { describe, expect, it } from 'vitest'
import {
  dealerContainerLabel,
  keepPairsTogether,
  pairSiblingOf,
  pairWindow,
  quoteReferenceLabel,
} from '@/features/cotizaciones/lib/quote-pairs'

interface Row {
  id: string
  pair: string | null
}

/** Una suelta. */
const s = (id: string): Row => ({ id, pair: null })
/** Las dos filas de una pareja, la de 20 primero (como las deja el orden del listado). */
const p = (name: string): Row[] => [
  { id: `${name}-20`, pair: name },
  { id: `${name}-40`, pair: name },
]

const pairOf = (r: Row) => r.pair

/** Una página tal como la arma el listado: ventana leída con `pairWindow` y ajustada. */
function page(all: Row[], n: number, size: number): string[] {
  const from = (n - 1) * size
  const { start, end } = pairWindow(from, size)
  return keepPairsTogether(all.slice(start, end + 1), {
    from,
    size,
    pairOf,
  }).map((r) => r.id)
}

/** Todas las páginas de `all`. */
function pages(all: Row[], size: number): string[][] {
  const count = Math.max(1, Math.ceil(all.length / size))
  return Array.from({ length: count }, (_, i) => page(all, i + 1, size))
}

describe('pairWindow', () => {
  it('la página 1 no tiene fila anterior; las demás leen una de cada lado', () => {
    expect(pairWindow(0, 20)).toEqual({ start: 0, end: 20 })
    expect(pairWindow(20, 20)).toEqual({ start: 19, end: 40 })
    expect(pairWindow(10, 10)).toEqual({ start: 9, end: 20 })
  })
})

describe('keepPairsTogether', () => {
  it('sin parejas es la página tal cual', () => {
    const all = Array.from({ length: 45 }, (_, i) => s(`s${i}`))
    expect(page(all, 2, 20)).toEqual(all.slice(20, 40).map((r) => r.id))
  })

  it('el 20 que cierra la página pasa a la siguiente, y la siguiente lo antepone', () => {
    // Filas 0-18 sueltas, la pareja en 19-20: el corte (20) cae en medio.
    const all = [
      ...Array.from({ length: 19 }, (_, i) => s(`s${i}`)),
      ...p('A'),
      ...Array.from({ length: 5 }, (_, i) => s(`t${i}`)),
    ]
    const [p1, p2] = pages(all, 20)
    expect(p1).toHaveLength(19)
    expect(p1).not.toContain('A-20')
    expect(p2?.slice(0, 2)).toEqual(['A-20', 'A-40'])
    expect(p2).toHaveLength(2 + 5)
  })

  it('una pareja que cabe entera en la página no se mueve', () => {
    const all = [
      ...Array.from({ length: 18 }, (_, i) => s(`s${i}`)),
      ...p('A'),
      ...Array.from({ length: 4 }, (_, i) => s(`t${i}`)),
    ]
    expect(page(all, 1, 20)).toEqual(all.slice(0, 20).map((r) => r.id))
    expect(page(all, 2, 20)).toEqual(all.slice(20).map((r) => r.id))
  })

  it('compara el id de la pareja, no el contenedor: dos parejas seguidas no se confunden', () => {
    // El corte cae entre A-40 y B-20: nada se mueve.
    const all = [
      ...Array.from({ length: 18 }, (_, i) => s(`s${i}`)),
      ...p('A'),
      ...p('B'),
      s('z'),
    ]
    expect(page(all, 1, 20)).toEqual(all.slice(0, 20).map((r) => r.id))
    expect(page(all, 2, 20)).toEqual(['B-20', 'B-40', 'z'])
  })

  it('un filtro que deja sólo el 40 de una pareja: ninguna vecina comparte su id, no se mueve nada', () => {
    const all = [
      ...Array.from({ length: 19 }, (_, i) => s(`s${i}`)),
      { id: 'A-40', pair: 'A' },
      { id: 'B-40', pair: 'B' },
      ...Array.from({ length: 3 }, (_, i) => s(`t${i}`)),
    ]
    expect(page(all, 1, 20)).toEqual(all.slice(0, 20).map((r) => r.id))
    expect(page(all, 2, 20)).toEqual(all.slice(20).map((r) => r.id))
  })

  it('la última página nunca queda vacía, ni siquiera cuando la pareja cierra la lista', () => {
    const all = [...Array.from({ length: 19 }, (_, i) => s(`s${i}`)), ...p('A')]
    const [p1, p2] = pages(all, 20)
    expect(p1).toHaveLength(19)
    expect(p2).toEqual(['A-20', 'A-40'])
  })

  it('con páginas de 10 (el historial del lead) funciona igual', () => {
    const all = [...Array.from({ length: 9 }, (_, i) => s(`s${i}`)), ...p('A')]
    const [p1, p2] = pages(all, 10)
    expect(p1).toHaveLength(9)
    expect(p2).toEqual(['A-20', 'A-40'])
  })

  it('recorriendo todas las páginas: cada fila una sola vez, en orden, y cada pareja entera en una página', () => {
    // Una mezcla con parejas en todas las posiciones posibles del corte, varias seguidas y el final en pareja.
    const all: Row[] = []
    let n = 0
    for (let i = 0; i < 40; i += 1) {
      if (i % 3 === 0) {
        all.push(...p(`P${i}`))
      } else if (i % 7 === 0) {
        all.push(s(`x${n}`), ...p(`Q${i}`))
        n += 1
      } else {
        all.push(s(`s${i}`))
      }
    }
    for (const size of [2, 3, 5, 10, 20]) {
      const all2 = pages(all, size)
      expect(all2.flat()).toEqual(all.map((r) => r.id))
      for (const [i, ids] of all2.entries()) {
        expect(ids.length).toBeGreaterThan(0)
        expect(ids.length).toBeLessThanOrEqual(size + 1)
        // Ninguna pareja asoma por un borde de la página.
        const rows = ids.map((id) => all.find((r) => r.id === id) as Row)
        for (const edge of [rows[0], rows.at(-1)]) {
          if (edge?.pair) {
            expect(rows.filter((r) => r.pair === edge.pair)).toHaveLength(2)
          }
        }
        // La última puede ser corta; las demás tienen de size - 1 a size + 1.
        if (i < all2.length - 1) {
          expect(ids.length).toBeGreaterThanOrEqual(size - 1)
        }
      }
    }
  })
})

describe('pairSiblingOf', () => {
  const rows = [...p('A'), s('x'), ...p('B')].map((r) => ({
    id: r.id,
    dealer_pair_id: r.pair,
  }))

  it('devuelve la otra mitad, nunca a sí misma', () => {
    expect(pairSiblingOf(rows[0] as (typeof rows)[0], rows)).toBe(rows[1])
    expect(pairSiblingOf(rows[1] as (typeof rows)[0], rows)).toBe(rows[0])
  })

  it('una suelta, o una pareja cuya hermana no está en el pool, da null', () => {
    expect(
      pairSiblingOf({ id: 'x', dealer_pair_id: null }, [
        { id: 'x', dealer_pair_id: null },
      ]),
    ).toBeNull()
    expect(
      pairSiblingOf({ id: 'A-40', dealer_pair_id: 'A' }, [
        { id: 'A-40', dealer_pair_id: 'A' },
        { id: 'B-20', dealer_pair_id: 'B' },
      ]),
    ).toBeNull()
  })
})

describe('dealerContainerLabel', () => {
  it('«20 pies» y «40 pies»; cualquier otra cosa, null', () => {
    expect(dealerContainerLabel(20)).toBe('20 pies')
    expect(dealerContainerLabel(40)).toBe('40 pies')
    expect(dealerContainerLabel(30)).toBeNull()
    expect(dealerContainerLabel(null)).toBeNull()
    expect(dealerContainerLabel(undefined)).toBeNull()
  })
})

describe('quoteReferenceLabel', () => {
  const base = { title: 'Dealer Miami', lead_name: 'Ana' }

  it('una dealer en pareja lleva el contenedor: el 20 y el 40 se distinguen', () => {
    expect(
      quoteReferenceLabel({
        ...base,
        dealer_container: 20,
        dealer_pair_id: 'p',
      }),
    ).toBe('Dealer Miami · 20 pies')
    expect(
      quoteReferenceLabel({
        ...base,
        dealer_container: 40,
        dealer_pair_id: 'p',
      }),
    ).toBe('Dealer Miami · 40 pies')
  })

  it('una dealer suelta y los otros orígenes salen como siempre', () => {
    expect(
      quoteReferenceLabel({
        ...base,
        dealer_container: 20,
        dealer_pair_id: null,
      }),
    ).toBe('Dealer Miami')
    expect(quoteReferenceLabel(base)).toBe('Dealer Miami')
  })

  it('sin título cae al cliente y luego a «Cotización», con el contenedor si es pareja', () => {
    expect(
      quoteReferenceLabel({
        title: null,
        lead_name: 'Ana',
        dealer_container: 40,
        dealer_pair_id: 'p',
      }),
    ).toBe('Ana · 40 pies')
    expect(quoteReferenceLabel({ title: null, lead_name: null })).toBe(
      'Cotización',
    )
  })
})
