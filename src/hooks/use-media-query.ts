'use client'

import { useCallback, useSyncExternalStore } from 'react'

/**
 * Suscripción a un media query. Usa `useSyncExternalStore` para ser SSR-safe
 * (snapshot del server = `false`) y evitar setState-en-effect.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', onChange)
      return () => mql.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

/**
 * `true` a partir del breakpoint `xl` (1280px) — el mismo que usa
 * `QuoteWizardShell` para pasar de drawers mobile a 3 columnas desktop. En
 * mobile la columna derecha ya vive dentro de un `Drawer`, así que el detalle
 * se muestra maestro-detalle (no otro drawer anidado).
 */
export function useIsDesktop(): boolean {
  return useMediaQuery('(min-width: 1280px)')
}
