'use client'

import { useEffect, useRef } from 'react'
import type { FilterParamsApi } from '@/components/ui/filters/use-filter-params'

/**
 * Recuerda los filtros de una página mientras dura la pestaña.
 *
 * La URL ya cubre el refresh, el back/forward y compartir el enlace. Lo que no
 * cubre es salir por el menú y volver: ese enlace no lleva query. Aquí se
 * guarda la última selección por página y se restaura **solo** si la URL de
 * entrada no trae ningún filtro propio — así un enlace compartido o un acceso
 * directo con filtros siempre gana.
 *
 * `sessionStorage` a propósito: la memoria muere al cerrar la pestaña, no se
 * arrastra entre sesiones ni entre usuarios del mismo navegador.
 */
export function useFilterMemory(storageKey: string, api: FilterParamsApi) {
  const key = `filters:${storageKey}:query`
  const restored = useRef(false)
  const { managedParams, get, restore } = api

  useEffect(() => {
    const current = new URLSearchParams()
    for (const param of managedParams) {
      const value = get(param)
      if (value) {
        current.set(param, value)
      }
    }

    // Primer render: si la URL no trae filtros, recupera los de la visita
    // anterior. Después de eso, este efecto solo guarda.
    if (!restored.current) {
      restored.current = true
      if ([...current.keys()].length === 0) {
        const stored = window.sessionStorage.getItem(key)
        if (stored) {
          const entries = [...new URLSearchParams(stored).entries()]
            .filter(([param]) => managedParams.includes(param))
            .map(([param, value]) => ({ param, value }))
          if (entries.length > 0) {
            restore(entries)
            return
          }
        }
      }
    }

    window.sessionStorage.setItem(key, current.toString())
  }, [key, managedParams, get, restore])
}
