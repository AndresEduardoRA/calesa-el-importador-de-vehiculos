'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Suscripción a un media query.
 *
 * El editor no puede resolver el responsive solo con clases de Tailwind: el
 * riel de escritorio y la hoja inferior de móvil no son el mismo árbol con otro
 * estilo, son dos árboles distintos. Pintar los dos y ocultar uno duplicaría
 * los paneles (dos inspectores editando el mismo nodo, dos cuadrículas de fotos
 * pidiendo las mismas miniaturas), así que se elige uno solo en JS.
 *
 * Se usa `useSyncExternalStore` y no un `useEffect` con estado: el efecto haría
 * un set-state en el montaje — el aviso que el repo no tolera — y además React
 * ya sabe encajar el snapshot de servidor con el de cliente sin desincronizar
 * la hidratación.
 */
export function useMediaQuery(query: string, serverValue = false): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onStoreChange)
      return () => mql.removeEventListener('change', onStoreChange)
    },
    [query],
  )

  const getSnapshot = useCallback(
    () => window.matchMedia(query).matches,
    [query],
  )
  const getServerSnapshot = useCallback(() => serverValue, [serverValue])

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}
