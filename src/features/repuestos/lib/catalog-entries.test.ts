import { describe, expect, it } from 'vitest'
import type { PartsCatalogEntry } from '../types'
import {
  countLoadedCatalogs,
  splitEntries,
  swapNeighborId,
} from './catalog-entries'

function entry(
  id: string,
  sortOrder: number,
  isActive = true,
  name = id,
): PartsCatalogEntry {
  return { id, name, description: null, sortOrder, isActive }
}

describe('splitEntries', () => {
  it('ordena por sort_order, desempata por nombre y separa los desactivados', () => {
    const { active, inactive } = splitEntries([
      entry('c', 30),
      entry('b2', 20, true, 'Beta'),
      entry('b1', 20, true, 'Alfa'),
      entry('z', 5, false),
      entry('a', 10),
    ])
    expect(active.map((e) => e.id)).toEqual(['a', 'b1', 'b2', 'c'])
    expect(inactive.map((e) => e.id)).toEqual(['z'])
  })

  it('no muta la lista de entrada', () => {
    const input = [entry('b', 2), entry('a', 1)]
    splitEntries(input)
    expect(input.map((e) => e.id)).toEqual(['b', 'a'])
  })
})

describe('swapNeighborId', () => {
  const active = [entry('a', 10), entry('b', 20), entry('c', 30)]

  it('devuelve el vecino de arriba y de abajo', () => {
    expect(swapNeighborId(active, 'b', 'up')).toBe('a')
    expect(swapNeighborId(active, 'b', 'down')).toBe('c')
  })

  it('devuelve null en los bordes y para un id que no es activo', () => {
    expect(swapNeighborId(active, 'a', 'up')).toBeNull()
    expect(swapNeighborId(active, 'c', 'down')).toBeNull()
    expect(swapNeighborId(active, 'nope', 'up')).toBeNull()
  })
})

describe('countLoadedCatalogs', () => {
  it('cuenta sólo los catálogos con algún valor activo', () => {
    expect(
      countLoadedCatalogs([
        { entries: [entry('a', 1)] },
        { entries: [] },
        { entries: [entry('x', 1, false)] },
      ]),
    ).toBe(1)
  })
})
