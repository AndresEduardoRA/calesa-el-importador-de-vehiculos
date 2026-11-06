/**
 * Esquema declarativo del panel de filtros de `/vehiculos`, uno por origen.
 * Puro: cada builder recibe lo que la página ya cargó y devuelve la
 * descripción que consume `FilterShell` — el mismo patrón que
 * `vehiculos/lib/vehicles-filters.ts`.
 *
 * `CATALOG_FILTER_PARAMS` es la única fuente de verdad de los nombres de
 * param. `status` reusa el `estado` de siempre; `category` y los siete de la
 * ficha técnica China son nuevos y no chocan con `origen`/`q`/`page`.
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
} as const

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
 * Dealer: el estado (Activas · Archivadas · Todas), el `p_status` de la RPC, y el
 * tipo de vehículo (Moto · Auto Gasolina · USA → Chile · Híbrido / Eléctrico), el
 * `p_type`: se resuelve en el servidor DENTRO de la consulta por cursor (filtrar en
 * el navegador una página ya paginada escondería fichas sin avisar). Los dos son de
 * selección única. Sin faceta de marca (la de China lee las últimas 2000 filas, un
 * corte silencioso: el buscador ya encuentra por marca).
 */
export function buildDealerFilterGroups(): FilterGroupDef[] {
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
          param: CATALOG_FILTER_PARAMS.type,
          options: VEHICLE_TYPE_OPTIONS.map((o) => ({
            value: o.key,
            label: o.label,
          })),
        },
      ],
    },
  ]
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
