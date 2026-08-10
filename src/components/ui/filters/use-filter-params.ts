'use client'

import { useMemo } from 'react'
import { parseAsString, useQueryStates } from 'nuqs'
import { parseList, serializeList, toggleListValue } from '@/lib/filter-params'
import { allFilterParams } from '@/components/ui/filters/build-active-chips'
import type { FilterGroupDef } from '@/components/ui/filters/types'

export interface FilterParamsApi {
  /** Valor crudo de un param (`null` si no está). */
  get: (param: string) => string | null
  /** Valores de un param multi-valor (CSV). */
  getList: (param: string) => string[]
  /** Escribe (o borra, con `null`) un param y resetea la paginación. */
  set: (param: string, value: string | null) => void
  /** Escribe varios params de una vez (una sola navegación). */
  setMany: (entries: { param: string; value: string | null }[]) => void
  /** Añade/quita un valor de un param multi-valor. */
  toggle: (param: string, value: string) => void
  /**
   * Reescribe todos los params gobernados **sin** apilar historial: es una
   * restauración, no una acción del usuario (ver `useFilterMemory`).
   */
  restore: (entries: { param: string; value: string | null }[]) => void
  /** Params gobernados por el esquema + búsqueda/orden (sin `page`). */
  managedParams: string[]
}

export interface FilterParamsConfig {
  searchParam: string
  pageParam: string
  sortParam?: string | undefined
}

/**
 * Estado de filtros en la URL, sobre `nuqs`.
 *
 * La URL es la única fuente de verdad: sobrevive al refresh, al back/forward y
 * a compartir el enlace. `shallow: false` es obligatorio aquí — sin él la
 * navegación no llega al servidor y los Server Components no vuelven a
 * consultar, que es justo de donde salen los resultados.
 *
 * El mapa de parsers se deriva del esquema de la página, así que añadir un
 * filtro nuevo no obliga a tocar este hook.
 */
export function useFilterParams(
  groups: FilterGroupDef[],
  { searchParam, pageParam, sortParam }: FilterParamsConfig,
): FilterParamsApi {
  const managedParams = useMemo(() => {
    const params = new Set(allFilterParams(groups))
    params.add(searchParam)
    if (sortParam) {
      params.add(sortParam)
    }
    return [...params]
  }, [groups, searchParam, sortParam])

  const keyMap = useMemo(() => {
    const map: Record<string, typeof parseAsString> = {}
    for (const param of managedParams) {
      map[param] = parseAsString
    }
    // La paginación se resetea en cada cambio de filtro, así que también se
    // gobierna desde aquí (no la escribe nadie más: `PaginationBar` son links).
    map[pageParam] = parseAsString
    return map
  }, [managedParams, pageParam])

  const [values, setValues] = useQueryStates(keyMap, {
    history: 'push',
    shallow: false,
    scroll: false,
    clearOnDefault: true,
  })

  return useMemo<FilterParamsApi>(() => {
    const get = (param: string) => values[param] ?? null
    const getList = (param: string) => parseList(get(param))

    const setMany = (entries: { param: string; value: string | null }[]) => {
      const patch: Record<string, string | null> = { [pageParam]: null }
      for (const { param, value } of entries) {
        patch[param] = value || null
      }
      void setValues(patch)
    }

    const restore = (entries: { param: string; value: string | null }[]) => {
      const patch: Record<string, string | null> = {}
      for (const param of managedParams) {
        patch[param] = null
      }
      for (const { param, value } of entries) {
        patch[param] = value || null
      }
      void setValues(patch, { history: 'replace' })
    }

    return {
      get,
      getList,
      set: (param, value) => setMany([{ param, value }]),
      setMany,
      restore,
      toggle: (param, value) =>
        setMany([
          {
            param,
            value: serializeList(toggleListValue(getList(param), value)),
          },
        ]),
      managedParams,
    }
  }, [values, setValues, pageParam, managedParams])
}
