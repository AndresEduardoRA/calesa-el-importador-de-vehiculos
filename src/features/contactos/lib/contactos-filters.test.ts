import { describe, expect, it } from 'vitest'
import {
  countEmpresas,
  filterEmpresas,
  matchesCategoryFilter,
  matchesEmpresaSearch,
  matchesVisibilityFilter,
} from '@/features/contactos/lib/contactos-filters'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'

function makeEmpresa(
  overrides: Partial<EmpresaWithCategories> & { id: string },
): EmpresaWithCategories {
  return {
    address: null,
    categoryIds: [],
    city: null,
    country: 'Bolivia',
    created_at: '2026-01-01T00:00:00Z',
    email: null,
    name: 'Empresa Genérica',
    notes: null,
    owner_id: 'owner-1',
    people: [],
    personCount: 0,
    phone: null,
    relation: null,
    updated_at: '2026-01-01T00:00:00Z',
    updated_by: null,
    visibility: 'private',
    ...overrides,
  }
}

describe('matchesEmpresaSearch', () => {
  it('matchea por nombre, sin distinguir mayúsculas ni acentos', () => {
    const e = makeEmpresa({ id: '1', name: 'Chapería Iquique Norte' })
    expect(matchesEmpresaSearch(e, 'chaperia')).toBe(true)
    expect(matchesEmpresaSearch(e, 'CHAPERÍA')).toBe(true)
  })

  it('matchea por ciudad o país', () => {
    const e = makeEmpresa({ id: '1', city: 'Iquique', country: 'Chile' })
    expect(matchesEmpresaSearch(e, 'iquique')).toBe(true)
    expect(matchesEmpresaSearch(e, 'chile')).toBe(true)
    expect(matchesEmpresaSearch(e, 'nadie')).toBe(false)
  })

  it('una búsqueda vacía no filtra nada', () => {
    const e = makeEmpresa({ id: '1' })
    expect(matchesEmpresaSearch(e, '')).toBe(true)
    expect(matchesEmpresaSearch(e, '   ')).toBe(true)
  })
})

describe('matchesVisibilityFilter', () => {
  it('"all" no filtra', () => {
    expect(matchesVisibilityFilter(makeEmpresa({ id: '1' }), 'all')).toBe(true)
  })

  it('filtra por visibilidad exacta', () => {
    expect(
      matchesVisibilityFilter(
        makeEmpresa({ id: '1', visibility: 'shared' }),
        'shared',
      ),
    ).toBe(true)
    expect(
      matchesVisibilityFilter(
        makeEmpresa({ id: '1', visibility: 'private' }),
        'shared',
      ),
    ).toBe(false)
  })
})

describe('matchesCategoryFilter', () => {
  it('set vacío no filtra', () => {
    expect(matchesCategoryFilter(makeEmpresa({ id: '1' }), new Set())).toBe(
      true,
    )
  })

  it('exige intersección entre las categorías de la empresa y las seleccionadas', () => {
    const e = makeEmpresa({ id: '1', categoryIds: ['cat-a', 'cat-b'] })
    expect(matchesCategoryFilter(e, new Set(['cat-b']))).toBe(true)
    expect(matchesCategoryFilter(e, new Set(['cat-c']))).toBe(false)
  })
})

describe('filterEmpresas', () => {
  it('combina búsqueda, visibilidad y categorías', () => {
    const empresas = [
      makeEmpresa({
        id: '1',
        name: 'Aduanera del Sur',
        visibility: 'shared',
        categoryIds: ['despachante'],
      }),
      makeEmpresa({
        id: '2',
        name: 'MSC',
        visibility: 'shared',
        categoryIds: ['naviera'],
      }),
      makeEmpresa({
        id: '3',
        name: 'Chapería Iquique Norte',
        visibility: 'private',
        categoryIds: ['chaperia'],
      }),
    ]
    expect(
      filterEmpresas(empresas, '', 'shared', new Set()).map((e) => e.id),
    ).toEqual(['1', '2'])
    expect(
      filterEmpresas(empresas, '', 'all', new Set(['naviera'])).map(
        (e) => e.id,
      ),
    ).toEqual(['2'])
    expect(filterEmpresas(empresas, 'aduanera', 'all', new Set())).toHaveLength(
      1,
    )
    expect(filterEmpresas(empresas, 'zzz', 'all', new Set())).toEqual([])
  })
})

describe('countEmpresas', () => {
  it('cuenta por visibilidad y por categoría sobre la lista completa', () => {
    const empresas = [
      makeEmpresa({
        id: '1',
        visibility: 'shared',
        categoryIds: ['despachante'],
      }),
      makeEmpresa({
        id: '2',
        visibility: 'shared',
        categoryIds: ['naviera', 'despachante'],
      }),
      makeEmpresa({ id: '3', visibility: 'private', categoryIds: [] }),
    ]
    expect(countEmpresas(empresas)).toEqual({
      all: 3,
      shared: 2,
      private: 1,
      byCategory: { despachante: 2, naviera: 1 },
    })
  })

  it('con la lista vacía', () => {
    expect(countEmpresas([])).toEqual({
      all: 0,
      shared: 0,
      private: 0,
      byCategory: {},
    })
  })
})
