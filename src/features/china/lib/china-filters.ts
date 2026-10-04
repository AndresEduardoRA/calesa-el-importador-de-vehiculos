/**
 * Los filtros de `/china` (la hoja de unidades), en un solo lugar: los nombres de param de la URL,
 * cómo se leen y el esquema del panel. Puro, sin I/O ni React: lo usan la query (servidor), el
 * panel (cliente) y los tests. Misma forma que `repuestos/lib/pedidos-filters`.
 *
 * **La URL es la única fuente de verdad** (nuqs + `FilterShell`): un filtro sobrevive al refresco,
 * al back/forward y al enlace compartido. Por eso todo valor que llega de ahí se valida antes de
 * tocar una query: un uuid que no lo es o un texto con comodines no llegan al filtro tal cual.
 *
 * Cliente, modelo, VIN y contenedor son filtros de **texto** y no listas: con cientos de unidades,
 * una lista de checkboxes no se puede recorrer. La fase sí es una lista (una decena).
 */

import { parseList, type FilterSearchParams } from '@/lib/filter-params'
import { escapeLikePattern } from '@/lib/search-pattern'
import type {
  FilterGroupDef,
  FilterOptionItem,
} from '@/components/ui/filters/types'

/** Unidades por página. */
export const CHINA_PAGE_SIZE = 50

export const CHINA_FILTER_PARAMS = {
  search: 'q',
  cliente: 'cliente',
  modelo: 'modelo',
  vin: 'vin',
  fase: 'fase',
  contenedor: 'contenedor',
} as const

/** Todos los params que gobierna la pantalla (para «quitar filtros»). */
export const CHINA_MANAGED_PARAMS: readonly string[] = [
  ...Object.values(CHINA_FILTER_PARAMS),
  'page',
]

export interface ChinaFilters {
  /** Texto del buscador: modelo, cliente o VIN. */
  q: string | null
  cliente: string | null
  modelo: string | null
  vin: string | null
  fases: string[]
  contenedor: string | null
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_TEXT = 100

/** Sólo uuids: un valor de otra forma no entra a un `in (...)`. */
function parseUuidList(value: string | undefined): string[] {
  return parseList(value).filter((v) => UUID_RE.test(v))
}

/** Texto recortado y acotado, o `null` si queda vacío. */
function parseText(value: string | undefined): string | null {
  const trimmed = (value ?? '').trim().slice(0, MAX_TEXT)
  return trimmed || null
}

export function parseChinaFilters(sp: FilterSearchParams): ChinaFilters {
  const P = CHINA_FILTER_PARAMS
  return {
    q: parseText(sp[P.search]),
    cliente: parseText(sp[P.cliente]),
    modelo: parseText(sp[P.modelo]),
    vin: parseText(sp[P.vin]),
    fases: parseUuidList(sp[P.fase]),
    contenedor: parseText(sp[P.contenedor]),
  }
}

/** `%texto%` con los comodines del usuario escapados (patrón de `ILIKE`). */
export function containsPattern(text: string): string {
  return `%${escapeLikePattern(text)}%`
}

/** ¿Hay algún filtro puesto? Distingue «no hay unidades» de «el filtro no dejó ninguna». */
export function hasChinaFilters(f: ChinaFilters): boolean {
  return (
    f.q != null ||
    f.cliente != null ||
    f.modelo != null ||
    f.vin != null ||
    f.fases.length > 0 ||
    f.contenedor != null
  )
}

export interface ChinaFilterOptions {
  states: FilterOptionItem[]
}

/** El esquema del panel: lo que `FilterShell` dibuja. */
export function buildChinaFilterGroups(
  options: ChinaFilterOptions,
): FilterGroupDef[] {
  const P = CHINA_FILTER_PARAMS
  return [
    {
      id: 'fase',
      label: 'Fase',
      defaultOpen: true,
      fields: [
        {
          kind: 'multi',
          label: 'Fase',
          param: P.fase,
          options: options.states,
        },
      ],
    },
    {
      id: 'cliente',
      label: 'Cliente y modelo',
      defaultOpen: true,
      fields: [
        {
          kind: 'text',
          label: 'Cliente',
          param: P.cliente,
          placeholder: 'Nombre del cliente…',
        },
        {
          kind: 'text',
          label: 'Modelo',
          param: P.modelo,
          placeholder: 'Marca, modelo o año…',
        },
        {
          kind: 'text',
          label: 'VIN',
          param: P.vin,
          placeholder: 'VIN o parte…',
        },
      ],
    },
    {
      id: 'contenedor',
      label: 'Contenedor',
      fields: [
        {
          kind: 'text',
          label: 'Contenedor',
          param: P.contenedor,
          placeholder: 'Número de contenedor…',
        },
      ],
    },
  ]
}
