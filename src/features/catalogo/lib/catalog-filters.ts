/**
 * Esquema declarativo del panel de filtros de `/vehiculos`, uno por origen.
 * Puro: cada builder recibe lo que la página ya cargó y devuelve la
 * descripción que consume `FilterShell` — el mismo patrón que
 * `vehiculos/lib/vehicles-filters.ts`.
 *
 * `CATALOG_FILTER_PARAMS` es la única fuente de verdad de los nombres de
 * param. `status` reusa el `estado` de siempre; `category` y los siete de la
 * ficha técnica China son nuevos y no chocan con `origen`/`q`/`page`. Dealer
 * reusa `estado`, `marca` y `anio_min`/`anio_max`, y suma los suyos sin chocar
 * con `dvid`/`dtab`/`nuevo` (su drawer y su alta); `con_precio` NO es
 * `condicion`, que en China es la condición del vehículo.
 */

import {
  parseList,
  parseNumberParam,
  type FilterSearchParams,
} from '@/lib/filter-params'
import {
  CATALOG_CONDITIONS,
  CATALOG_CONDITION_LABEL,
  CATALOG_FUEL_TYPE_LABEL,
  CATALOG_DRIVETRAIN_LABEL,
  CATALOG_TRANSMISSION_LABEL,
  CATALOG_BODY_STYLE_LABEL,
  isCatalogCondition,
  type CatalogCondition,
} from '@/features/cotizaciones/china/lib/catalog-vehicle-options'
import { VEHICLE_TYPE_OPTIONS } from '@/features/cotizaciones/lib/vehicle-type'
import {
  decodeDealerFilterValue,
  dealerPriceRangeLabel,
  encodeDealerFilterValue,
  isDealerPriceCondition,
  type DealerFilterFacets,
  type DealerListFilters,
  type DealerPriceCondition,
} from '@/features/catalogo/lib/dealer-filters'
import {
  Constants,
  type CatalogCategory,
  type CatalogFuelType,
  type CatalogDrivetrain,
  type CatalogBodyStyle,
  type TransmissionType,
} from '@/types/database'
import type { FilterGroupDef } from '@/components/ui/filters/types'

export const CATALOG_FILTER_PARAMS = {
  status: 'estado',
  /** Dealer: el tipo de vehículo (`p_type` de la RPC). */
  type: 'tipo',
  category: 'categoria',
  brand: 'marca',
  yearMin: 'anio_min',
  yearMax: 'anio_max',
  fuel: 'combustible',
  drivetrain: 'traccion',
  transmission: 'transmision',
  bodyStyle: 'carroceria',
  condition: 'condicion',
  /** Dealer (D6): los filtros de ficha, el resto de los `p_*` de la RPC. */
  model: 'modelo',
  mileageMin: 'millas_min',
  mileageMax: 'millas_max',
  priceMin: 'precio_min',
  priceMax: 'precio_max',
  priceCondition: 'con_precio',
  dealer: 'dealer',
  location: 'ubicacion',
  color: 'color',
} as const

/**
 * Los params que borra «Quitar filtros» del vacío de la lista dealer: todos los de
 * su panel **menos el estado** (el aviso nombra el estado, y el estado solo ya tiene
 * su propio vacío sin botón). No sale de los grupos del panel: con las facetas
 * caídas esos grupos no están, y sus params igual se borran.
 */
export const DEALER_CLEARABLE_FILTER_PARAMS = [
  CATALOG_FILTER_PARAMS.type,
  CATALOG_FILTER_PARAMS.brand,
  CATALOG_FILTER_PARAMS.model,
  CATALOG_FILTER_PARAMS.yearMin,
  CATALOG_FILTER_PARAMS.yearMax,
  CATALOG_FILTER_PARAMS.mileageMin,
  CATALOG_FILTER_PARAMS.mileageMax,
  CATALOG_FILTER_PARAMS.priceMin,
  CATALOG_FILTER_PARAMS.priceMax,
  CATALOG_FILTER_PARAMS.priceCondition,
  CATALOG_FILTER_PARAMS.dealer,
  CATALOG_FILTER_PARAMS.location,
  CATALOG_FILTER_PARAMS.color,
] as const

export function buildOfficeFilterGroups(): FilterGroupDef[] {
  return [
    {
      id: 'estado',
      label: 'Estado',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Estado',
          param: CATALOG_FILTER_PARAMS.status,
          options: [
            { value: 'available', label: 'Disponible' },
            { value: 'reserved', label: 'Reservado' },
            { value: 'sold', label: 'Vendido' },
            { value: 'withdrawn', label: 'Retirado' },
          ],
        },
      ],
    },
  ]
}

/**
 * Dealer: el estado (Activas · Archivadas · Todas, el `p_status` de la RPC), el tipo
 * (`p_type`) y los filtros de ficha de D6 (docs/catalogo-dealer.md): marca, modelo,
 * año, millas, precio, «con precio nuevo / usado», dealer, ubicación y color. **Todos
 * se resuelven en el servidor DENTRO de la consulta por cursor** (`search_dealer_vehicles`):
 * filtrar en el navegador una página ya paginada escondería fichas sin avisar.
 *
 * Las opciones de marca, modelo, dealer, ubicación y color salen de
 * `dealer_filter_facets()`: los valores distintos de TODAS las fichas, por saltos de
 * índice (no de «las últimas N»: la faceta de China lee 2000 filas y PostgREST corta en
 * 1000, así que un valor que sólo tienen las fichas viejas desaparecía). No dependen del
 * estado ni de los otros filtros, y los modelos van todos (con buscador), no acotados a
 * la marca elegida. Con las facetas caídas (`null`) esos grupos no salen; un campo sin
 * opciones tampoco. Cada opción lleva el texto codificado en el `value`
 * (`encodeDealerFilterValue`: una coma no rompe el CSV de la URL) y tal cual en el `label`.
 *
 * El rango de precio dice contra qué precio compara (`dealerPriceRangeLabel`): sin
 * «con precio», cualquiera de los dos; con uno elegido, sólo ése.
 */
export function buildDealerFilterGroups(
  facets: DealerFilterFacets | null,
  priceCondition: DealerPriceCondition | null,
): FilterGroupDef[] {
  const P = CATALOG_FILTER_PARAMS
  const multi = (
    label: string,
    param: string,
    values: string[] | undefined,
  ): FilterGroupDef['fields'] =>
    values && values.length > 0
      ? [
          {
            kind: 'multi',
            label,
            param,
            options: values.map((v) => ({
              value: encodeDealerFilterValue(v),
              label: v,
            })),
            searchable: values.length > 8,
            collapseAfter: 8,
          },
        ]
      : []

  const groups: FilterGroupDef[] = [
    {
      id: 'estado',
      label: 'Estado',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Estado',
          param: P.status,
          options: [
            { value: 'active', label: 'Activas' },
            { value: 'archived', label: 'Archivadas' },
            { value: 'all', label: 'Todas' },
          ],
        },
      ],
    },
    {
      id: 'tipo',
      label: 'Tipo',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Tipo',
          param: P.type,
          options: VEHICLE_TYPE_OPTIONS.map((o) => ({
            value: o.key,
            label: o.label,
          })),
        },
      ],
    },
    {
      id: 'marca',
      label: 'Marca y modelo',
      fields: [
        ...multi('Marca', P.brand, facets?.brands),
        ...multi('Modelo', P.model, facets?.models),
      ],
    },
    {
      id: 'anio-millas',
      label: 'Año y millas',
      fields: [
        {
          kind: 'range',
          label: 'Año',
          minParam: P.yearMin,
          maxParam: P.yearMax,
          placeholderMin: 'Desde',
          placeholderMax: 'Hasta',
        },
        {
          kind: 'range',
          label: 'Millas',
          minParam: P.mileageMin,
          maxParam: P.mileageMax,
          step: '1000',
        },
      ],
    },
    {
      id: 'precio',
      label: 'Precio',
      fields: [
        {
          kind: 'single',
          label: 'Con precio',
          param: P.priceCondition,
          options: [
            { value: 'new', label: 'Con precio nuevo' },
            { value: 'used', label: 'Con precio usado' },
          ],
        },
        {
          kind: 'range',
          label: dealerPriceRangeLabel(priceCondition),
          minParam: P.priceMin,
          maxParam: P.priceMax,
          unit: '$',
          step: '100',
        },
      ],
    },
    {
      id: 'dealer',
      label: 'Dealer',
      fields: [
        ...multi('Dealer', P.dealer, facets?.dealers),
        ...multi('Ubicación', P.location, facets?.locations),
      ],
    },
    {
      id: 'color',
      label: 'Color',
      fields: multi('Color', P.color, facets?.colors),
    },
  ]
  return groups.filter((g) => g.fields.length > 0)
}

/** Un entero en `[min, max]`, o `null` (vacío, basura, decimal o fuera de rango). */
function intParam(
  value: string | undefined,
  min: number,
  max: number,
): number | null {
  const n = parseNumberParam(value)
  return n != null && Number.isInteger(n) && n >= min && n <= max ? n : null
}

/** Un mínimo mayor que el máximo se da vuelta: «2020 – 2015» es 2015–2020. */
function ordered(
  a: number | null,
  b: number | null,
): [number | null, number | null] {
  return a != null && b != null && a > b ? [b, a] : [a, b]
}

/**
 * Lee los filtros de ficha dealer de la URL. Nada inválido llega a PostgREST (que lo
 * rechazaría con 22023):
 *
 * - **Texto** (marca, modelo, dealer, ubicación, color): cada valor se decodifica y
 *   **sólo queda si es una opción** de `facets` (igualdad exacta). Con las facetas
 *   caídas (`null`) no se aplica ninguno: el panel no tiene cómo mostrarlo y sería un
 *   filtro invisible.
 * - **Año** entero 1900–2100 (el CHECK de la columna); **millas** entero ≥ 0;
 *   **precio** finito ≥ 0. Si no, se descarta. Un rango invertido se da vuelta.
 * - **Con precio**: `new` o `used`; otra cosa, sin filtro.
 *
 * El estado y el tipo siguen con `asDealerStatus` / `asDealerType`.
 */
export function parseDealerFilters(
  sp: FilterSearchParams,
  facets: DealerFilterFacets | null,
): DealerListFilters {
  const P = CATALOG_FILTER_PARAMS
  const known = (param: string, options: string[] | undefined): string[] => {
    if (!options) {
      return []
    }
    const allowed = new Set(options)
    return [
      ...new Set(parseList(sp[param]).map(decodeDealerFilterValue)),
    ].filter((v) => allowed.has(v))
  }
  const price = (value: string | undefined): number | null => {
    const n = parseNumberParam(value)
    return n != null && n >= 0 ? n : null
  }
  const [yearMin, yearMax] = ordered(
    intParam(sp[P.yearMin], 1900, 2100),
    intParam(sp[P.yearMax], 1900, 2100),
  )
  const [mileageMin, mileageMax] = ordered(
    intParam(sp[P.mileageMin], 0, 2_147_483_647),
    intParam(sp[P.mileageMax], 0, 2_147_483_647),
  )
  const [priceMin, priceMax] = ordered(
    price(sp[P.priceMin]),
    price(sp[P.priceMax]),
  )
  const condition = sp[P.priceCondition]
  return {
    brands: known(P.brand, facets?.brands),
    models: known(P.model, facets?.models),
    yearMin,
    yearMax,
    mileageMin,
    mileageMax,
    priceMin,
    priceMax,
    priceCondition: isDealerPriceCondition(condition) ? condition : null,
    dealers: known(P.dealer, facets?.dealers),
    locations: known(P.location, facets?.locations),
    colors: known(P.color, facets?.colors),
  }
}

/** Filtros de ficha técnica China ya normalizados desde la URL. */
export interface ChinaFilters {
  categoryId: string
  brands: string[]
  yearMin: number | null
  yearMax: number | null
  fuelTypes: CatalogFuelType[]
  drivetrains: CatalogDrivetrain[]
  transmissions: TransmissionType[]
  bodyStyles: CatalogBodyStyle[]
  condition: CatalogCondition | null
}

/**
 * Lee los filtros de la URL. Los cuatro campos que son enum real de Postgres
 * se validan contra los `Constants` generados (igual que
 * `parseVehicleFilters`): un param manipulado a mano no llega nunca a
 * PostgREST. `condition` no es un enum de la BD (es `text` con CHECK), así
 * que se valida contra `CATALOG_CONDITIONS`.
 */
export function parseChinaFilters(sp: FilterSearchParams): ChinaFilters {
  const P = CATALOG_FILTER_PARAMS
  const keep = <T extends string>(values: string[], allowed: readonly T[]) =>
    values.filter((v): v is T => (allowed as readonly string[]).includes(v))

  const condition = sp[P.condition]
  return {
    categoryId: sp[P.category] ?? '',
    brands: parseList(sp[P.brand]),
    yearMin: parseNumberParam(sp[P.yearMin]),
    yearMax: parseNumberParam(sp[P.yearMax]),
    fuelTypes: keep(
      parseList(sp[P.fuel]),
      Constants.public.Enums.catalog_fuel_type,
    ),
    drivetrains: keep(
      parseList(sp[P.drivetrain]),
      Constants.public.Enums.catalog_drivetrain,
    ),
    transmissions: keep(
      parseList(sp[P.transmission]),
      Constants.public.Enums.transmission_type,
    ),
    bodyStyles: keep(
      parseList(sp[P.bodyStyle]),
      Constants.public.Enums.catalog_body_style,
    ),
    condition: isCatalogCondition(condition) ? condition : null,
  }
}

export function buildChinaFilterGroups(
  categories: CatalogCategory[],
  brands: string[],
): FilterGroupDef[] {
  const P = CATALOG_FILTER_PARAMS
  const groups: FilterGroupDef[] = []

  if (categories.length > 0) {
    groups.push({
      id: 'categoria',
      label: 'Categoría',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Categoría',
          param: P.category,
          options: categories.map((c) => ({ value: c.id, label: c.name })),
        },
      ],
    })
  }

  if (brands.length > 0) {
    groups.push({
      id: 'marca',
      label: 'Marca',
      fields: [
        {
          kind: 'multi',
          label: 'Marca',
          param: P.brand,
          options: brands.map((b) => ({ value: b, label: b })),
          collapseAfter: 8,
        },
      ],
    })
  }

  groups.push({
    id: 'ficha-tecnica',
    label: 'Ficha técnica',
    fields: [
      {
        kind: 'range',
        label: 'Año',
        minParam: P.yearMin,
        maxParam: P.yearMax,
      },
      {
        kind: 'multi',
        label: 'Combustible',
        param: P.fuel,
        options: Constants.public.Enums.catalog_fuel_type.map((v) => ({
          value: v,
          label: CATALOG_FUEL_TYPE_LABEL[v],
        })),
      },
      {
        kind: 'multi',
        label: 'Tracción',
        param: P.drivetrain,
        options: Constants.public.Enums.catalog_drivetrain.map((v) => ({
          value: v,
          label: CATALOG_DRIVETRAIN_LABEL[v],
        })),
      },
      {
        kind: 'multi',
        label: 'Transmisión',
        param: P.transmission,
        options: Constants.public.Enums.transmission_type.map((v) => ({
          value: v,
          label: CATALOG_TRANSMISSION_LABEL[v],
        })),
      },
      {
        kind: 'multi',
        label: 'Carrocería',
        param: P.bodyStyle,
        options: Constants.public.Enums.catalog_body_style.map((v) => ({
          value: v,
          label: CATALOG_BODY_STYLE_LABEL[v],
        })),
      },
      {
        kind: 'single',
        label: 'Condición',
        param: P.condition,
        options: CATALOG_CONDITIONS.map((v) => ({
          value: v,
          label: CATALOG_CONDITION_LABEL[v],
        })),
      },
    ],
  })

  return groups
}
