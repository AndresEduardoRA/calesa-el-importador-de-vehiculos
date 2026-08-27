'use client'

import { createContext, useContext } from 'react'
import { hydrateVisited, setVisitedScope } from '@/lib/visited-store'

const ProfileContext = createContext<string | null>(null)

/**
 * Publica el id del perfil al árbol de cliente. Los layouts autenticados ya
 * resolvieron el perfil server-side, así que el valor es fijo por request y no
 * necesita estado: el valor refleja el prop directamente, igual que
 * `LiveProvider`.
 *
 * Se monta en los **dos** layouts autenticados —`(dashboard)` y `(logistica)`—
 * porque el layout raíz cubre también rutas sin sesión (`/auth/login`,
 * `/bloqueado`) y ahí no hay perfil que publicar.
 *
 * `setVisitedScope`/`hydrateVisited` se llaman en el cuerpo del render, no en
 * un efecto: los efectos corren hijo→padre, así que un efecto dejaría a las
 * cards del listado leyendo el historial del scope equivocado en el primer
 * commit. Ambas son idempotentes/seguras de repetir (salen temprano si nada
 * cambió), así que el doble render de StrictMode y los re-renders por
 * `router.refresh()` no molestan.
 */
export function ProfileProvider({
  profileId,
  initialVisited,
  visitedTtlHours,
  children,
}: {
  profileId: string
  initialVisited: Record<string, number>
  visitedTtlHours: number
  children: React.ReactNode
}) {
  setVisitedScope(profileId)
  hydrateVisited(profileId, initialVisited, visitedTtlHours)

  return (
    <ProfileContext.Provider value={profileId}>
      {children}
    </ProfileContext.Provider>
  )
}

/** `null` fuera de un layout autenticado. */
export function useProfileId(): string | null {
  return useContext(ProfileContext)
}
