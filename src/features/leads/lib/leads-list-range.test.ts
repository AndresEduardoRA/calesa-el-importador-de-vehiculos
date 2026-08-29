import { describe, expect, it } from 'vitest'
import {
  LEADS_LIST_MAX_JUMP_PAGES,
  LEADS_LIST_PAGE_SIZE,
  buildLeadsListRange,
} from '@/features/leads/lib/leads-list-range'

describe('buildLeadsListRange — una sola página (sin toPage)', () => {
  it('página 1 arranca en 0', () => {
    expect(buildLeadsListRange(1)).toEqual({
      from: 0,
      to: LEADS_LIST_PAGE_SIZE - 1,
      page: 1,
    })
  })

  it('página N arma exactamente un lote de LEADS_LIST_PAGE_SIZE', () => {
    const range = buildLeadsListRange(4)
    expect(range.to - range.from + 1).toBe(LEADS_LIST_PAGE_SIZE)
    expect(range.page).toBe(4)
  })

  it('páginas consecutivas no dejan huecos ni se solapan', () => {
    for (let page = 1; page < 10; page++) {
      const current = buildLeadsListRange(page)
      const next = buildLeadsListRange(page + 1)
      expect(next.from).toBe(current.to + 1)
    }
  })

  it('página/undefined no finito o negativo cae a la página 1', () => {
    expect(buildLeadsListRange(Number.NaN)).toEqual({
      from: 0,
      to: LEADS_LIST_PAGE_SIZE - 1,
      page: 1,
    })
    expect(buildLeadsListRange(-3)).toEqual({
      from: 0,
      to: LEADS_LIST_PAGE_SIZE - 1,
      page: 1,
    })
  })
})

describe('buildLeadsListRange — salto (con toPage)', () => {
  it('arma el rango ampliado desde la página 1 hasta toPage', () => {
    expect(buildLeadsListRange(1, 5)).toEqual({
      from: 0,
      to: 5 * LEADS_LIST_PAGE_SIZE - 1,
      page: 5,
    })
  })

  it('el rango del salto cubre exactamente la unión de sus páginas, sin duplicar leads', () => {
    const toPage = 6
    const jump = buildLeadsListRange(1, toPage)
    for (let page = 1; page <= toPage; page++) {
      const single = buildLeadsListRange(page)
      // El índice `from` de cada página cae dentro del rango del salto...
      expect(single.from).toBeGreaterThanOrEqual(jump.from)
      expect(single.to).toBeLessThanOrEqual(jump.to)
    }
    // ...y el rango del salto no cubre ni un índice más allá de la última página.
    expect(jump.to).toBe(buildLeadsListRange(toPage).to)
  })

  it('capa el salto a LEADS_LIST_MAX_JUMP_PAGES páginas de ancho', () => {
    const range = buildLeadsListRange(1, 1000)
    expect(range.page).toBe(LEADS_LIST_MAX_JUMP_PAGES)
    expect(range.to).toBe(LEADS_LIST_MAX_JUMP_PAGES * LEADS_LIST_PAGE_SIZE - 1)
  })

  it('el tope se cuenta desde `page`, no desde 1, cuando el salto no arranca en la página 1', () => {
    const range = buildLeadsListRange(10, 1000)
    expect(range.page).toBe(10 + LEADS_LIST_MAX_JUMP_PAGES - 1)
  })

  it('toPage menor a page se ignora: page es el piso, nunca arma un rango invertido', () => {
    const range = buildLeadsListRange(5, 2)
    expect(range.page).toBeGreaterThanOrEqual(5)
    expect(range.to).toBeGreaterThanOrEqual(range.from)
    expect(range).toEqual(buildLeadsListRange(5))
  })

  it('toPage no finito se trata como ausente', () => {
    expect(buildLeadsListRange(2, Number.NaN)).toEqual(buildLeadsListRange(2))
  })
})
