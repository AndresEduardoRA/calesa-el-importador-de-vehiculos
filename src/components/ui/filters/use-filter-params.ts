'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useMemo } from 'react'
import { parseList, serializeList, toggleListValue } from '@/lib/filter-params'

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
}

/**
 * Lectura/escritura de filtros sobre los searchParams. La URL es la única
 * fuente de verdad: los Server Components de cada página releen y consultan.
 */
export function useFilterParams(pageParam = 'page'): FilterParamsApi {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()

  const setMany = useCallback(
    (entries: { param: string; value: string | null }[]) => {
      const next = new URLSearchParams(params.toString())
      for (const { param, value } of entries) {
        if (value) {
          next.set(param, value)
        } else {
          next.delete(param)
        }
      }
      // Cualquier cambio de filtro invalida la página actual.
      next.delete(pageParam)
      const qs = next.toString()
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    },
    [params, pathname, router, pageParam],
  )

  return useMemo<FilterParamsApi>(() => {
    const get = (param: string) => params.get(param)
    const getList = (param: string) => parseList(params.get(param))
    return {
      get,
      getList,
      set: (param, value) => setMany([{ param, value }]),
      setMany,
      toggle: (param, value) =>
        setMany([
          {
            param,
            value: serializeList(toggleListValue(getList(param), value)),
          },
        ]),
    }
  }, [params, setMany])
}
