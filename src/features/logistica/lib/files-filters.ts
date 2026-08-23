/**
 * Esquema del filtro del explorador de archivos (`/logistica/archivos`).
 *
 * Es un esquema PROPIO, separado del de `logistics-filters.ts`: ahí se filtran
 * vehículos (fase, antigüedad, embarque, aforo) y acá se filtran archivos
 * (estado del documento, tipo, fecha de carga). Mezclarlos en el mismo
 * `storageKey` haría que la memoria de filtros de una pantalla contaminara la
 * otra con params que no significan lo mismo.
 *
 * Por eso también los nombres de param no colisionan con los del filtro de
 * vehículos —`archivo` en vez de `q`, `ordenar` en vez de `orden`—: la raíz del
 * explorador filtra vehículos y las hojas filtran archivos, y un enlace que
 * cruza de una a otra arrastra los dos juegos sin pisarse.
 */

import {
  parseDateFrom,
  parseDateTo,
  parseList,
  type FilterSearchParams,
} from '@/lib/filter-params'
import type {
  FilterGroupDef,
  FilterSortConfig,
} from '@/components/ui/filters/types'

/** Archivos por página en las hojas del explorador. Múltiplo de 2 y 3: llena
 *  la grilla de 1/2/3 columnas sin dejar una fila coja. */
export const FILES_PAGE_SIZE = 24

export const FILES_FILTER_PARAMS = {
  search: 'archivo',
  estado: 'estado',
  tipo: 'tipo',
  desde: 'desde',
  hasta: 'hasta',
  sort: 'ordenar',
} as const

/**
 * Params que el explorador codifica en la RUTA y no en el filtro: `por` (el
 * criterio de la raíz) y `page`. Se descartan al construir un enlace a otro
 * nivel para no arrastrar una página que ya no aplica — mismo criterio que
 * `ROUTE_ENCODED_PARAMS` en `logistics-filters.ts`.
 */
const ROUTE_ENCODED_PARAMS = ['por', 'page'] as const

/**
 * Estados que puede tener un archivo. `pending` no está: esa fila existe pero
 * no tiene `storage_path`, así que no es un archivo y el explorador no la
 * lista.
 */
export const FILE_STATUS_OPTIONS = [
  { value: 'uploaded', label: 'Por revisar' },
  { value: 'approved', label: 'Aprobado' },
  { value: 'rejected', label: 'Rechazado' },
] as const

/** Filtros ya normalizados desde la URL. `search` y `sort` los lee cada query
 *  directamente de `searchParams`, igual que en `logistics-filters.ts`. */
export interface FilesFilters {
  /** `uploaded` / `approved` / `rejected`. Vacío = todos. */
  estados: string[]
  /** ids de `document_types`. En la hoja por tipo lo fuerza la RUTA. */
  tipos: string[]
  /** ISO del inicio del día `?desde=`, o null. */
  from: string | null
  /** ISO del fin del día `?hasta=` (rango inclusivo), o null. */
  to: string | null
}

export function parseFilesFilters(sp: FilterSearchParams): FilesFilters {
  const P = FILES_FILTER_PARAMS
  return {
    estados: parseList(sp[P.estado]),
    tipos: parseList(sp[P.tipo]),
    from: parseDateFrom(sp[P.desde]),
    to: parseDateTo(sp[P.hasta]),
  }
}

/**
 * Query string para un enlace a otro nivel del explorador de archivos
 * (breadcrumb, tarjetas de `FolderGrid`): conserva todo el filtro activo —el
 * de vehículos de la raíz y el de archivos de las hojas, que no se pisan— y
 * descarta lo que la ruta destino codifica por su cuenta. Devuelve con o sin
 * `?` según haya params (nunca `?` solo).
 */
export function buildFilesQueryString(
  sp: FilterSearchParams,
  overrides?: Record<string, string | null>,
): string {
  const params = new URLSearchParams()
  const routeParams: readonly string[] = ROUTE_ENCODED_PARAMS
  for (const [key, value] of Object.entries(sp)) {
    if (value && !routeParams.includes(key)) {
      params.set(key, value)
    }
  }
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (value) {
      params.set(key, value)
    } else {
      params.delete(key)
    }
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export const FILES_SORT: FilterSortConfig = {
  param: FILES_FILTER_PARAMS.sort,
  label: 'Ordenar por',
  options: [
    { value: 'reciente', label: 'Más recientes primero' },
    { value: 'antiguo', label: 'Más antiguos primero' },
    { value: 'nombre', label: 'Nombre del archivo' },
  ],
}

/**
 * Panel de filtros de las hojas del explorador. `documentTypes` sale del
 * catálogo `document_types` activo, que trae la página.
 */
export function buildFilesFilterGroups(
  options: { documentTypes: { id: string; name: string }[] },
  /** La hoja `/logistica/archivos/tipo/{id}` fija el tipo por RUTA: mostrar
   *  ese grupo ahí sería un control redundante que además no hace nada (la
   *  página fuerza el valor de la ruta por encima del param). Mismo criterio
   *  que `hideFaseGroup` en `logistics-filters.ts`. */
  { hideTipoGroup = false }: { hideTipoGroup?: boolean } = {},
): FilterGroupDef[] {
  const P = FILES_FILTER_PARAMS

  const groups: FilterGroupDef[] = [
    {
      id: 'estado',
      label: 'Estado',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Estado',
          param: P.estado,
          options: FILE_STATUS_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
          })),
        },
      ],
    },
  ]

  if (!hideTipoGroup && options.documentTypes.length > 0) {
    groups.push({
      id: 'tipo',
      label: 'Tipo de documento',
      fields: [
        {
          kind: 'multi',
          label: 'Tipo de documento',
          param: P.tipo,
          options: options.documentTypes.map((t) => ({
            value: t.id,
            label: t.name,
          })),
          collapseAfter: 8,
          searchable: true,
        },
      ],
    })
  }

  groups.push({
    id: 'fecha',
    label: 'Fecha de carga',
    fields: [
      {
        kind: 'date-range',
        label: 'Fecha de carga',
        fromParam: P.desde,
        toParam: P.hasta,
      },
    ],
  })

  return groups
}
