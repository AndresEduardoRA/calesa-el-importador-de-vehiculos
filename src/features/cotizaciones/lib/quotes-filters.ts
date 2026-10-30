/**
 * Esquema del panel de filtros de cotizaciones y su lectura desde la URL.
 * Puro: recibe los catálogos ya cargados por la página.
 */

import {
  IMPORT_SOURCE_LABEL,
  KIND_LABEL,
} from '@/features/cotizaciones/constants'
import {
  parseBoolParam,
  parseDateFrom,
  parseDateTo,
  parseList,
  parseNumberParam,
  type FilterSearchParams,
} from '@/lib/filter-params'
import type { FilterGroupDef } from '@/components/ui/filters/types'
import { IMPORT_SOURCES } from '@/lib/import-source'
import type { QuoteFilterOptions } from '@/features/cotizaciones/queries/quote-filter-options'

export const QUOTE_FILTER_PARAMS = {
  owner: 'owner',
  status: 'status',
  reported: 'reportadas',
  kind: 'kind',
  importSource: 'fuente',
  advisor: 'asesor',
  totalMin: 'total_min',
  totalMax: 'total_max',
  createdFrom: 'creado_desde',
  createdTo: 'creado_hasta',
  showAll: 'todas',
} as const

/** `quotes.status` es `text`, pero la app solo escribe estos dos valores. */
export const QUOTE_STATUS_VALUES = ['active', 'invalid'] as const
export const QUOTE_KIND_VALUES = ['preliminary', 'final'] as const
/** Los cuatro orígenes; «USA» del filtro es subasta, y Compra directa USA
 * tiene su propia opción (no se mezclan). */
export const QUOTE_IMPORT_SOURCES = IMPORT_SOURCES

export function buildQuoteFilterGroups(
  options: QuoteFilterOptions,
): FilterGroupDef[] {
  const P = QUOTE_FILTER_PARAMS

  const groups: FilterGroupDef[] = [
    {
      id: 'vista',
      label: 'Vista',
      defaultOpen: true,
      fields: [
        {
          kind: 'single',
          label: 'Ver',
          param: P.owner,
          options: [
            { value: 'mine', label: 'Mis cotizaciones' },
            { value: 'favorites', label: 'Mis favoritos' },
          ],
        },
        {
          // Una sola opción a propósito: ausente = agrupado por vehículo
          // (el default), presente = todas. Con dos opciones explícitas el
          // estado por defecto se vería sin ninguna pastilla marcada aunque
          // el agrupado siga activo — acá "sin marcar" y "por defecto"
          // coinciden.
          kind: 'single',
          label: 'Agrupación',
          param: P.showAll,
          options: [{ value: 'si', label: 'Ver todas (sin agrupar)' }],
        },
      ],
    },
    {
      id: 'estado',
      label: 'Estado',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Estado',
          param: P.status,
          options: [
            { value: 'active', label: 'Activas' },
            { value: 'invalid', label: 'Inválidas' },
          ],
        },
        {
          kind: 'bool',
          label: 'Reportes',
          param: P.reported,
          trueLabel: 'Reportadas',
          falseLabel: 'Sin reportes',
        },
      ],
    },
    {
      id: 'tipo',
      label: 'Tipo y origen',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Tipo',
          param: P.kind,
          options: QUOTE_KIND_VALUES.map((v) => ({
            value: v,
            label: KIND_LABEL[v] ?? v,
          })),
        },
        {
          kind: 'multi',
          label: 'Origen de importación',
          param: P.importSource,
          options: QUOTE_IMPORT_SOURCES.map((v) => ({
            value: v,
            label: IMPORT_SOURCE_LABEL[v] ?? v,
          })),
        },
      ],
    },
  ]

  if (options.advisors.length > 0) {
    groups.push({
      id: 'asesor',
      label: 'Asesor',
      fields: [
        {
          kind: 'multi',
          label: 'Asesor',
          param: P.advisor,
          options: options.advisors.map((a) => ({
            value: a.id,
            label: a.name,
          })),
          searchable: options.advisors.length > 10,
          collapseAfter: 8,
        },
      ],
    })
  }

  groups.push(
    {
      id: 'monto',
      label: 'Monto',
      fields: [
        {
          kind: 'range',
          label: 'Total (USD)',
          minParam: P.totalMin,
          maxParam: P.totalMax,
          unit: '$',
          step: '100',
        },
      ],
    },
    {
      id: 'fecha',
      label: 'Fecha',
      fields: [
        {
          kind: 'date-range',
          label: 'Fecha de creación',
          fromParam: P.createdFrom,
          toParam: P.createdTo,
        },
      ],
    },
  )

  return groups
}

/** Filtros de cotizaciones ya normalizados desde la URL. */
export interface QuoteFilters {
  owner: string | undefined
  statuses: string[]
  reported: boolean | null
  kinds: string[]
  importSources: string[]
  advisors: string[]
  totalMin: number | null
  totalMax: number | null
  createdFrom: string | null
  createdTo: string | null
  /** `true` = mostrar todas las cotizaciones de cada vehículo (sin agrupar).
   * Default `false` (agrupado) cuando el param no viene en la URL. */
  showAllQuotes: boolean
}

export function parseQuoteFilters(sp: FilterSearchParams): QuoteFilters {
  const P = QUOTE_FILTER_PARAMS
  const keep = (values: string[], allowed: readonly string[]) =>
    values.filter((v) => allowed.includes(v))

  const rawStatus = parseList(sp[P.status])
  // Compatibilidad: `?status=reported` nunca fue un valor de la columna
  // (`quotes.status` solo vale 'active'|'invalid'); se traduce al filtro real.
  const legacyReported = rawStatus.includes('reported')

  return {
    owner: sp[P.owner],
    statuses: keep(rawStatus, QUOTE_STATUS_VALUES),
    reported: legacyReported ? true : parseBoolParam(sp[P.reported]),
    kinds: keep(parseList(sp[P.kind]), QUOTE_KIND_VALUES),
    importSources: keep(parseList(sp[P.importSource]), QUOTE_IMPORT_SOURCES),
    advisors: parseList(sp[P.advisor]),
    totalMin: parseNumberParam(sp[P.totalMin]),
    totalMax: parseNumberParam(sp[P.totalMax]),
    createdFrom: parseDateFrom(sp[P.createdFrom]),
    createdTo: parseDateTo(sp[P.createdTo]),
    showAllQuotes: sp[P.showAll] === 'si',
  }
}
