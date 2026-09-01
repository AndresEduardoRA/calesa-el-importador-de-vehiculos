import { describe, expect, it } from 'vitest'
import {
  findAmbiguousBodyStyles,
  findAmbiguousFuelTypes,
  findUncoveredBodyStyles,
} from '@/features/configuracion/lib/catalog-coverage'
import type { CatalogBodyStyle, CatalogFuelType } from '@/types/database'

const BODY_UNIVERSE: readonly CatalogBodyStyle[] = ['auto', 'camion', 'utv']
const FUEL_UNIVERSE: readonly CatalogFuelType[] = ['gasoline', 'electric']

interface Row {
  body_styles: CatalogBodyStyle[]
  fuel_types: CatalogFuelType[]
  is_active: boolean
}

function makeRow(overrides: Partial<Row> = {}): Row {
  return {
    body_styles: [],
    fuel_types: [],
    is_active: true,
    ...overrides,
  }
}

describe('findUncoveredBodyStyles', () => {
  it('lista los valores del universo sin ninguna fila activa que los cubra', () => {
    const rows = [makeRow({ body_styles: ['auto'] })]
    expect(findUncoveredBodyStyles(rows, BODY_UNIVERSE)).toEqual([
      'camion',
      'utv',
    ])
  })

  it('universo completamente cubierto: lista vacía', () => {
    const rows = [makeRow({ body_styles: ['auto', 'camion', 'utv'] })]
    expect(findUncoveredBodyStyles(rows, BODY_UNIVERSE)).toEqual([])
  })

  it('una fila inactiva no cuenta como cobertura', () => {
    const rows = [makeRow({ body_styles: ['auto'], is_active: false })]
    expect(findUncoveredBodyStyles(rows, BODY_UNIVERSE)).toEqual([
      'auto',
      'camion',
      'utv',
    ])
  })
})

describe('findAmbiguousBodyStyles', () => {
  it('sin duplicados: lista vacía', () => {
    const rows = [
      makeRow({ body_styles: ['auto'] }),
      makeRow({ body_styles: ['camion'] }),
    ]
    expect(findAmbiguousBodyStyles(rows, BODY_UNIVERSE)).toEqual([])
  })

  it('dos filas activas cubren la misma carrocería: ambigua', () => {
    const rows = [
      makeRow({ body_styles: ['auto'] }),
      makeRow({ body_styles: ['auto'] }),
    ]
    expect(findAmbiguousBodyStyles(rows, BODY_UNIVERSE)).toEqual(['auto'])
  })

  it('una de las dos filas está inactiva: no es ambigua (cuenta 1, no 2)', () => {
    const rows = [
      makeRow({ body_styles: ['auto'] }),
      makeRow({ body_styles: ['auto'], is_active: false }),
    ]
    expect(findAmbiguousBodyStyles(rows, BODY_UNIVERSE)).toEqual([])
  })
})

describe('findAmbiguousFuelTypes', () => {
  it('dos filas activas cubren el mismo combustible: ambigua', () => {
    const rows = [
      makeRow({ fuel_types: ['electric'] }),
      makeRow({ fuel_types: ['electric'] }),
    ]
    expect(findAmbiguousFuelTypes(rows, FUEL_UNIVERSE)).toEqual(['electric'])
  })

  it('una de las dos filas está inactiva: no es ambigua', () => {
    const rows = [
      makeRow({ fuel_types: ['electric'] }),
      makeRow({ fuel_types: ['electric'], is_active: false }),
    ]
    expect(findAmbiguousFuelTypes(rows, FUEL_UNIVERSE)).toEqual([])
  })
})
