import { describe, expect, it } from 'vitest'
import {
  buildDealerFilterGroups,
  CATALOG_FILTER_PARAMS,
  DEALER_CLEARABLE_FILTER_PARAMS,
  parseDealerFilters,
} from '@/features/catalogo/lib/catalog-filters'
import {
  cleanFacetValues,
  decodeDealerFilterValue,
  dealerFiltersKey,
  dealerFiltersToRpcArgs,
  dealerPriceRangeLabel,
  dealerRpcArgsFromKey,
  EMPTY_DEALER_FILTERS,
  encodeDealerFilterValue,
  hasDealerFilters,
  type DealerFilterFacets,
} from '@/features/catalogo/lib/dealer-filters'
import type { FilterField } from '@/components/ui/filters/types'

const FACETS: DealerFilterFacets = {
  brands: ['Ford', 'Toyota'],
  models: ['Corolla', 'Ranger'],
  dealers: ['AutoNation, Inc.', 'Dealer 1 Motors'],
  locations: ['Houston, TX', 'Miami, FL'],
  colors: ['Blanco', 'Rojo 50%'],
}

describe('los nombres de los params de la lista dealer', () => {
  it('no se repiten, reusan los de China donde aplica y no usan `condicion` (en China es la condición del vehículo)', () => {
    const values = Object.values(CATALOG_FILTER_PARAMS)
    expect(new Set(values).size).toBe(values.length)
    expect(CATALOG_FILTER_PARAMS.brand).toBe('marca')
    expect(CATALOG_FILTER_PARAMS.yearMin).toBe('anio_min')
    expect(CATALOG_FILTER_PARAMS.yearMax).toBe('anio_max')
    expect(CATALOG_FILTER_PARAMS.priceCondition).toBe('con_precio')
    // Ninguno choca con los params propios de la pestaña.
    for (const own of ['q', 'origen', 'page', 'dvid', 'dtab', 'nuevo']) {
      expect(values, own).not.toContain(own)
    }
  })

  it('«Quitar filtros» borra todos los del panel dealer menos el estado', () => {
    const panelParams = buildDealerFilterGroups(FACETS, null)
      .flatMap((g) => g.fields)
      .flatMap((f: FilterField) =>
        f.kind === 'range'
          ? [f.minParam, f.maxParam]
          : 'param' in f
            ? [f.param]
            : [],
      )
    expect([...DEALER_CLEARABLE_FILTER_PARAMS].sort()).toEqual(
      panelParams.filter((p) => p !== CATALOG_FILTER_PARAMS.status).sort(),
    )
    expect(DEALER_CLEARABLE_FILTER_PARAMS).not.toContain(
      CATALOG_FILTER_PARAMS.status,
    )
  })
})

describe('el panel dealer (buildDealerFilterGroups)', () => {
  it('con facetas: estado, tipo, marca y modelo, año y millas, precio, dealer y ubicación, color', () => {
    const groups = buildDealerFilterGroups(FACETS, null)
    expect(groups.map((g) => g.id)).toEqual([
      'estado',
      'tipo',
      'marca',
      'anio-millas',
      'precio',
      'dealer',
      'color',
    ])
    const fields = groups.flatMap((g) => g.fields)
    const multi = fields.filter((f) => f.kind === 'multi')
    expect(multi.map((f) => f.param)).toEqual([
      'marca',
      'modelo',
      'dealer',
      'ubicacion',
      'color',
    ])
  })

  it('cada opción lleva el texto codificado en el value (una coma no rompe el CSV de la URL) y tal cual en el label', () => {
    const fields = buildDealerFilterGroups(FACETS, null).flatMap(
      (g) => g.fields,
    )
    const location = fields.find(
      (f) => f.kind === 'multi' && f.param === 'ubicacion',
    )
    if (location?.kind !== 'multi') {
      throw new Error('falta el filtro de ubicación')
    }
    expect(location.options).toEqual([
      { value: 'Houston%2C TX', label: 'Houston, TX' },
      { value: 'Miami%2C FL', label: 'Miami, FL' },
    ])
    expect(location.options.every((o) => !o.value.includes(','))).toBe(true)
  })

  it('sin facetas (la lectura falló) salen sólo los grupos que no dependen de ellas; un campo sin opciones tampoco sale', () => {
    expect(buildDealerFilterGroups(null, null).map((g) => g.id)).toEqual([
      'estado',
      'tipo',
      'anio-millas',
      'precio',
    ])
    const groups = buildDealerFilterGroups(
      { ...FACETS, models: [], colors: [] },
      null,
    )
    expect(groups.map((g) => g.id)).not.toContain('color')
    const marca = groups.find((g) => g.id === 'marca')!
    expect(marca.fields.map((f) => f.label)).toEqual(['Marca'])
  })

  it('el rango de precio dice contra qué precio compara: los dos sin condición, sólo uno con ella', () => {
    const priceLabel = (cond: 'new' | 'used' | null): string =>
      buildDealerFilterGroups(FACETS, cond)
        .find((g) => g.id === 'precio')!
        .fields.find((f) => f.kind === 'range')!.label
    expect(priceLabel(null)).toBe('Precio (nuevo o usado)')
    expect(priceLabel('new')).toBe('Precio nuevo')
    expect(priceLabel('used')).toBe('Precio usado')
    expect(dealerPriceRangeLabel(null)).toBe(priceLabel(null))
  })
})

describe('parseDealerFilters: nada inválido llega a PostgREST', () => {
  it('sin params, ningún filtro (y los args de la RPC son {}: el pedido de siempre)', () => {
    const f = parseDealerFilters({}, FACETS)
    expect(f).toEqual(EMPTY_DEALER_FILTERS)
    expect(hasDealerFilters(f)).toBe(false)
    expect(dealerFiltersToRpcArgs(f)).toEqual({})
  })

  it('los de texto se decodifican y sólo quedan si son una opción (igualdad exacta: ni mayúsculas ni espacios)', () => {
    const f = parseDealerFilters(
      {
        marca: 'Toyota,toyota,Toyota,Lada',
        modelo: ' Corolla ',
        dealer: encodeDealerFilterValue('AutoNation, Inc.'),
        ubicacion: [
          encodeDealerFilterValue('Houston, TX'),
          'Houston',
          ' TX',
        ].join(','),
        color: encodeDealerFilterValue('Rojo 50%'),
      },
      FACETS,
    )
    expect(f.brands).toEqual(['Toyota'])
    // parseList recorta cada valor del CSV (como en todos los filtros multi).
    expect(f.models).toEqual(['Corolla'])
    expect(f.dealers).toEqual(['AutoNation, Inc.'])
    expect(f.locations).toEqual(['Houston, TX'])
    expect(f.colors).toEqual(['Rojo 50%'])
  })

  it('con las facetas caídas no se aplica ningún filtro de texto (sería un filtro invisible); los rangos sí', () => {
    const f = parseDealerFilters(
      { marca: 'Toyota', color: 'Blanco', anio_min: '2015' },
      null,
    )
    expect(f.brands).toEqual([])
    expect(f.colors).toEqual([])
    expect(f.yearMin).toBe(2015)
  })

  it('año entero 1900-2100, millas entero >= 0, precio finito >= 0: lo demás se descarta', () => {
    const f = parseDealerFilters(
      {
        anio_min: '1899',
        anio_max: '2020.5',
        millas_min: '-1',
        millas_max: 'mucho',
        precio_min: '-0.01',
        precio_max: 'Infinity',
      },
      FACETS,
    )
    expect(f).toMatchObject({
      yearMin: null,
      yearMax: null,
      mileageMin: null,
      mileageMax: null,
      priceMin: null,
      priceMax: null,
    })
    const g = parseDealerFilters(
      {
        anio_min: '1900',
        anio_max: '2100',
        millas_min: '0',
        millas_max: '30000',
        precio_min: '0',
        precio_max: '19999.99',
      },
      FACETS,
    )
    expect(g).toMatchObject({
      yearMin: 1900,
      yearMax: 2100,
      mileageMin: 0,
      mileageMax: 30000,
      priceMin: 0,
      priceMax: 19999.99,
    })
  })

  it('un rango invertido se da vuelta (la RPC lo rechazaría con 22023): «2020 – 2015» es 2015–2020', () => {
    const f = parseDealerFilters(
      {
        anio_min: '2020',
        anio_max: '2015',
        millas_min: '50000',
        millas_max: '10',
        precio_min: '30000',
        precio_max: '20000',
      },
      FACETS,
    )
    expect([f.yearMin, f.yearMax]).toEqual([2015, 2020])
    expect([f.mileageMin, f.mileageMax]).toEqual([10, 50000])
    expect([f.priceMin, f.priceMax]).toEqual([20000, 30000])
    // Un solo lado no se toca.
    expect(parseDealerFilters({ anio_min: '2020' }, FACETS).yearMax).toBeNull()
  })

  it('«con precio»: new o used; otra cosa, sin filtro', () => {
    expect(
      parseDealerFilters({ con_precio: 'new' }, FACETS).priceCondition,
    ).toBe('new')
    expect(
      parseDealerFilters({ con_precio: 'used' }, FACETS).priceCondition,
    ).toBe('used')
    expect(
      parseDealerFilters({ con_precio: 'nuevo' }, FACETS).priceCondition,
    ).toBeNull()
    expect(
      parseDealerFilters({ con_precio: 'NEW' }, FACETS).priceCondition,
    ).toBeNull()
  })
})

describe('los args de la RPC y la clave de la consulta', () => {
  it('sólo viajan los filtros con valor, con los nombres de la RPC', () => {
    const f = parseDealerFilters(
      {
        marca: 'Toyota,Ford',
        anio_min: '2015',
        con_precio: 'used',
        precio_max: '20000',
      },
      FACETS,
    )
    expect(hasDealerFilters(f)).toBe(true)
    expect(dealerFiltersToRpcArgs(f)).toEqual({
      p_brands: ['Toyota', 'Ford'],
      p_year_min: 2015,
      p_price_condition: 'used',
      p_price_max: 20000,
    })
  })

  it('la clave es la misma para dos objetos con los mismos valores, distinta si cambia uno, y vuelve a los mismos args', () => {
    const a = parseDealerFilters({ marca: 'Toyota', anio_min: '2015' }, FACETS)
    const b = parseDealerFilters({ anio_min: '2015', marca: 'Toyota' }, FACETS)
    expect(a).not.toBe(b)
    expect(dealerFiltersKey(a)).toBe(dealerFiltersKey(b))
    expect(dealerFiltersKey(a)).not.toBe(
      dealerFiltersKey({ ...a, yearMin: 2016 }),
    )
    expect(dealerRpcArgsFromKey(dealerFiltersKey(a))).toEqual(
      dealerFiltersToRpcArgs(a),
    )
    expect(dealerFiltersKey(EMPTY_DEALER_FILTERS)).toBe('{}')
    expect(dealerRpcArgsFromKey('')).toEqual({})
  })
})

describe('el códec de los valores de texto y la limpieza de las facetas', () => {
  it('ida y vuelta: la coma y el % sobreviven al CSV; lo demás queda igual', () => {
    for (const v of [
      'Toyota',
      'Houston, TX',
      '50%',
      'a%2Cb',
      '%25',
      ',,',
      'Ñandú, Ltda.',
    ]) {
      expect(decodeDealerFilterValue(encodeDealerFilterValue(v)), v).toBe(v)
      expect(encodeDealerFilterValue(v), v).not.toContain(',')
    }
    expect(encodeDealerFilterValue('Toyota')).toBe('Toyota')
    // Un % que no es de los dos queda como está (sin romper la decodificación).
    expect(decodeDealerFilterValue('100%E0')).toBe('100%E0')
  })

  it('recorta, descarta vacíos y repetidos, ordena en español, y NO junta mayúsculas', () => {
    expect(
      cleanFacetValues([
        ' Toyota',
        'Toyota',
        '',
        '   ',
        'TOYOTA',
        'Ñandú',
        'Nissan',
        'audi',
      ]),
    ).toEqual(['audi', 'Nissan', 'Ñandú', 'Toyota', 'TOYOTA'])
    expect(cleanFacetValues(null)).toEqual([])
  })
})
