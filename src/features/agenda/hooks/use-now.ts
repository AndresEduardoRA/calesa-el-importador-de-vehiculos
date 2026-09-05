'use client'

import { useCallback, useRef, useSyncExternalStore } from 'react'

/**
 * Instante actual (ISO), recalculado cada minuto. `useSyncExternalStore` en
 * vez de `useEffect` + estado — mismo motivo que `@/hooks/use-media-query`:
 * evita un set-state en el montaje. Lo consume `resolveTaskVisualStatus`
 * (`lib/task-status.ts`) para decidir si una tarea pendiente está vencida:
 * "vencida y sin hacer" es el estado que más importa que se vea, así que
 * tiene que despertar solo con el reloj, no solo al navegar a otra fecha.
 * `null` en el snapshot de servidor: "ahora" no existe en el server — igual
 * que `useNowTopPx` en `week-view.tsx`, que resuelve un problema distinto
 * (un offset en px) y no comparte código con este hook a propósito.
 *
 * `getSnapshot` NO puede llamar `new Date().toISOString()` directo: cambia
 * en cada milisegundo, así que dos llamadas sucesivas (React vuelve a leer
 * el snapshot en cada render para detectar tearing) casi siempre difieren —
 * `useSyncExternalStore` lo interpreta como "la store cambió" y fuerza otro
 * render, que vuelve a leer un snapshot distinto, en loop infinito
 * ("Maximum update depth exceeded", confirmado en vivo). El snapshot tiene
 * que ser estable entre notificaciones de `subscribe`: se cachea en un ref y
 * solo se recalcula dentro del propio `setInterval`, que es quien avisa el
 * cambio con `onStoreChange`.
 */
export function useNow(): string {
  const cachedRef = useRef<string | undefined>(undefined)
  if (cachedRef.current === undefined) {
    cachedRef.current = new Date().toISOString()
  }

  const subscribe = useCallback((onStoreChange: () => void) => {
    const id = setInterval(() => {
      cachedRef.current = new Date().toISOString()
      onStoreChange()
    }, 60_000)
    return () => clearInterval(id)
  }, [])

  const getSnapshot = useCallback(() => cachedRef.current!, [])
  const getServerSnapshot = useCallback(() => EPOCH, [])

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

// Snapshot de servidor: un instante fijo (no "ahora", que no existe en SSR).
// Cualquier tarea con `due_at` posterior a esta fecha simplemente no se verá
// vencida hasta la primera hidratación en el cliente — no hay contenido
// visible en el server render que dependa de esto.
const EPOCH = new Date(0).toISOString()
