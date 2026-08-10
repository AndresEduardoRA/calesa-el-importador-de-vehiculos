/**
 * Esquema del panel de filtros de inventario. Puro: recibe los catálogos ya
 * cargados por la página (`getVehicleFilterOptions`) y devuelve la descripción
 * declarativa que consume `FilterShell`.
 *
 * Los nombres de param son los de la URL — `VEHICLE_FILTER_PARAMS` es la única
 * fuente de verdad y la comparte la query del listado.
 */

import {
  SALE_FLAG_OPTIONS,
  SALE_FLAG_VALUES,
  SALE_STATUS_OPTIONS,
} from '@/features/vehiculos/lib/auction-options'
import { TRANSMISSION_OPTIONS } from '@/features/vehiculos/lib/form-fields'
import {
  parseBoolParam,
  parseDateFrom,
  parseDateTo,
  parseList,
  parseNumberParam,
  type FilterSearchParams,
} from '@/lib/filter-params'
import {
  Constants,
  type SaleStatus,
  type TransmissionType,
} from '@/types/database'
import type { FilterGroupDef } from '@/components/ui/filters/types'
import type { VehicleFilterOptions } from '@/features/vehiculos/queries/vehicle-filter-options'

export const VEHICLE_FILTER_PARAMS = {
  subasta: 'subasta',
  saleStatus: 'venta',
  saleFlags: 'modalidad',
  state: 'estado',
  auctionFrom: 'cierre_desde',
  auctionTo: 'cierre_hasta',
  priceMin: 'precio_min',
  priceMax: 'precio_max',
  retailMin: 'retail_min',
  retailMax: 'retail_max',
  yearMin: 'anio_min',
  yearMax: 'anio_max',
  mileageMin: 'km_min',
  mileageMax: 'km_max',
  fuel: 'combustible',
  transmission: 'transmision',
  drivetrain: 'traccion',
  titleCode: 'titulo',
  runAndDrive: 'anda',
  hasKey: 'llave',
  port: 'puerto',
  hasLead: 'lead',
} as const

const toOptions = (values: string[]) =>
  values.map((v) => ({ value: v, label: v }))

/** Filtros de inventario ya normalizados desde la URL. */
export interface VehicleFilters {
  saleStatus: SaleStatus[]
  saleFlags: string[]
  states: string[]
  auctionFrom: string | null
  auctionTo: string | null
  priceMin: number | null
  priceMax: number | null
  retailMin: number | null
  retailMax: number | null
  yearMin: number | null
  yearMax: number | null
  mileageMin: number | null
  mileageMax: number | null
  fuel: string[]
  transmission: TransmissionType[]
  drivetrain: string[]
  titleCode: string[]
  runAndDrive: boolean | null
  hasKey: boolean | null
  ports: string[]
  hasLead: boolean | null
}

/**
 * Lee los filtros de la URL. Los valores de enum se validan contra los
 * `Constants` generados: un param manipulado a mano no llega nunca a PostgREST.
 */
export function parseVehicleFilters(sp: FilterSearchParams): VehicleFilters {
  const P = VEHICLE_FILTER_PARAMS
  const keep = <T extends string>(values: string[], allowed: readonly T[]) =>
    values.filter((v): v is T => (allowed as readonly string[]).includes(v))

  return {
    saleStatus: keep(
      parseList(sp[P.saleStatus]),
      Constants.public.Enums.sale_status,
    ),
    saleFlags: keep(parseList(sp[P.saleFlags]), SALE_FLAG_VALUES),
    states: parseList(sp[P.state]),
    auctionFrom: parseDateFrom(sp[P.auctionFrom]),
    auctionTo: parseDateTo(sp[P.auctionTo]),
    priceMin: parseNumberParam(sp[P.priceMin]),
    priceMax: parseNumberParam(sp[P.priceMax]),
    retailMin: parseNumberParam(sp[P.retailMin]),
    retailMax: parseNumberParam(sp[P.retailMax]),
    yearMin: parseNumberParam(sp[P.yearMin]),
    yearMax: parseNumberParam(sp[P.yearMax]),
    mileageMin: parseNumberParam(sp[P.mileageMin]),
    mileageMax: parseNumberParam(sp[P.mileageMax]),
    fuel: parseList(sp[P.fuel]),
    transmission: keep(
      parseList(sp[P.transmission]),
      Constants.public.Enums.transmission_type,
    ),
    drivetrain: parseList(sp[P.drivetrain]),
    titleCode: parseList(sp[P.titleCode]),
    runAndDrive: parseBoolParam(sp[P.runAndDrive]),
    hasKey: parseBoolParam(sp[P.hasKey]),
    ports: parseList(sp[P.port]),
    hasLead: parseBoolParam(sp[P.hasLead]),
  }
}

/**
 * Orden del panel: primero lo que más se usa para acotar inventario (precio,
 * año/millaje, condición), después la clasificación interna (estado actual,
 * subasta) y al final la ficha técnica y la logística.
 */
export function buildVehicleFilterGroups(
  options: VehicleFilterOptions,
): FilterGroupDef[] {
  const P = VEHICLE_FILTER_PARAMS

  const groups: FilterGroupDef[] = [
    {
      id: 'precio',
      label: 'Precio',
      defaultOpen: true,
      fields: [
        {
          kind: 'range',
          label: 'Compra inmediata (USD)',
          minParam: P.priceMin,
          maxParam: P.priceMax,
          unit: '$',
          placeholderMin: 'Mín.',
          placeholderMax: 'Máx.',
        },
        {
          kind: 'range',
          label: 'Valor de mercado (USD)',
          minParam: P.retailMin,
          maxParam: P.retailMax,
          unit: '$',
          placeholderMin: 'Mín.',
          placeholderMax: 'Máx.',
        },
      ],
    },
    {
      id: 'vehiculo',
      label: 'Año y millaje',
      defaultOpen: true,
      fields: [
        {
          kind: 'range',
          label: 'Año',
          minParam: P.yearMin,
          maxParam: P.yearMax,
          placeholderMin: '1990',
          placeholderMax: '2026',
        },
        {
          kind: 'range',
          label: 'Millaje',
          minParam: P.mileageMin,
          maxParam: P.mileageMax,
          step: '1000',
        },
      ],
    },
    {
      id: 'condicion',
      label: 'Condición',
      fields: [
        {
          kind: 'bool',
          label: 'Enciende y anda',
          param: P.runAndDrive,
          trueLabel: 'Anda',
          falseLabel: 'No anda',
        },
        {
          kind: 'bool',
          label: 'Llave',
          param: P.hasKey,
          trueLabel: 'Con llave',
          falseLabel: 'Sin llave',
        },
      ],
    },
  ]

  if (options.states.length > 0) {
    groups.push({
      id: 'estado',
      label: 'Estado actual',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Estado actual',
          param: P.state,
          options: options.states.map((s) => ({
            value: s.id,
            label: s.name,
            color: s.color,
          })),
          collapseAfter: 8,
        },
      ],
    })
  }

  groups.push(
    {
      id: 'subasta',
      label: 'Subasta',
      fields: [
        {
          // Atajo histórico (`?subasta=`): se conserva porque hay enlaces y
          // accesos directos apuntando a él desde el dashboard.
          kind: 'single',
          label: 'Atajos',
          param: P.subasta,
          options: [
            { value: 'activa', label: 'En subasta' },
            { value: 'proxima', label: 'Próxima subasta' },
          ],
        },
        {
          kind: 'multi',
          label: 'Estado de venta',
          param: P.saleStatus,
          options: SALE_STATUS_OPTIONS.map((o) => ({ ...o })),
        },
        {
          kind: 'multi',
          label: 'Modalidad',
          param: P.saleFlags,
          options: SALE_FLAG_OPTIONS.map((o) => ({ ...o })),
        },
        {
          kind: 'date-range',
          label: 'Cierre de subasta',
          fromParam: P.auctionFrom,
          toParam: P.auctionTo,
        },
      ],
    },
    {
      id: 'ficha',
      label: 'Ficha técnica',
      fields: [
        ...(options.fuelTypes.length > 0
          ? [
              {
                kind: 'multi' as const,
                label: 'Combustible',
                param: P.fuel,
                options: toOptions(options.fuelTypes),
                collapseAfter: 6,
              },
            ]
          : []),
        {
          kind: 'multi',
          label: 'Transmisión',
          param: P.transmission,
          // La opción vacía del formulario ('—') no es un filtro.
          options: TRANSMISSION_OPTIONS.filter((o) => o.value !== '').map(
            (o) => ({ value: o.value, label: o.label }),
          ),
        },
        ...(options.drivetrains.length > 0
          ? [
              {
                kind: 'multi' as const,
                label: 'Tren motriz',
                param: P.drivetrain,
                options: toOptions(options.drivetrains),
                collapseAfter: 6,
              },
            ]
          : []),
        ...(options.titleCodes.length > 0
          ? [
              {
                kind: 'multi' as const,
                label: 'Título',
                param: P.titleCode,
                options: toOptions(options.titleCodes),
                searchable: options.titleCodes.length > 10,
                collapseAfter: 8,
              },
            ]
          : []),
      ],
    },
    {
      id: 'logistica',
      label: 'Logística y cliente',
      fields: [
        ...(options.ports.length > 0
          ? [
              {
                kind: 'multi' as const,
                label: 'Puerto',
                param: P.port,
                options: options.ports.map((p) => ({
                  value: p.id,
                  label: p.name,
                })),
                searchable: options.ports.length > 10,
                collapseAfter: 8,
              },
            ]
          : []),
        {
          kind: 'bool',
          label: 'Cliente asignado',
          param: P.hasLead,
          trueLabel: 'Con lead',
          falseLabel: 'Sin lead',
        },
      ],
    },
  )

  return groups
}
