'use client'

import { useCallback, useSyncExternalStore } from 'react'
import { upsertVisited } from '@/lib/visited-actions'

/**
 * Historial de "visitado" de los listados, al estilo del historial del
 * navegador: la card que ya abriste queda marcada al volver a la grilla.
 *
 * `localStorage` es un caché de LECTURA, no la fuente de verdad: la fuente es
 * `public.visited_items` (persiste entre dispositivos). La escritura es
 * optimista — `markVisited` pinta local al instante y dispara el upsert al
 * servidor (`@/lib/visited-actions`) por detrás, sin esperar nunca la
 * respuesta. La hidratación desde el servidor (`hydrateVisited`) la llama
 * `ProfileProvider` con lo que ya trajo `@/lib/visited-queries` en el layout.
 * Es una ayuda de navegación personal, no un dato del dominio.
 *
 * El molde es el de `@/lib/layout/sidebar-collapsed`: store a nivel de módulo +
 * `useSyncExternalStore`. No un `useEffect` con estado — eso haría un set-state
 * en el montaje, el aviso que el repo no tolera (`react-hooks/set-state-in-effect`).
 */

/** Qué clase de entidad se marca. El prefijo de la clave en `localStorage`. */
export type VisitedKind =
  | 'lead'
  | 'quote'
  | 'vehicle'
  | 'catalog-office'
  | 'catalog-china'
  | 'event'
  | 'shipment'
  | 'customs'

export interface VisitedSnapshot {
  /** Timestamp en ms de la última visita, o `null` si nunca se abrió. */
  at: (kind: VisitedKind, id: string | null | undefined) => number | null
  /** Timestamp en ms del más reciente visitado de ese kind, o `null`. Derivado: no se almacena, se recalcula del propio historial. */
  lastAt: (kind: VisitedKind) => number | null
}

/**
 * 1 día y medio por defecto — configurable por admin en
 * `app_settings.visited_ttl_hours` (`hydrateVisited` la actualiza con el
 * valor real leído del servidor). Este default sólo rige antes de la primera
 * hidratación.
 */
let ttlMs = 36 * 60 * 60 * 1000
/** Tope de entradas por usuario; se descartan las más antiguas. */
const MAX_ENTRIES = 1000

const listeners = new Set<() => void>()

/**
 * Namespace del historial. El navegador puede ser compartido entre asesores,
 * así que cada perfil tiene su propia clave. Sin perfil (SSR, o antes de que
 * `ProfileProvider` monte) el store se comporta como vacío y **no escribe**:
 * marcar en un scope anónimo mezclaría historiales al iniciar sesión.
 */
let scope: string | null = null

/** `null` = todavía no se leyó `localStorage` en este scope. */
let cache: Map<string, number> | null = null

const EMPTY_SNAPSHOT: VisitedSnapshot = { at: () => null, lastAt: () => null }
let snapshot: VisitedSnapshot = EMPTY_SNAPSHOT

function storageKey(): string | null {
  return scope ? `visited:${scope}` : null
}

function entryKey(kind: VisitedKind, id: string): string {
  return `${kind}:${id}`
}

/** Descarta lo vencido y lo que sobra del tope, de más viejo a más nuevo. */
function prune(entries: Map<string, number>): Map<string, number> {
  const floor = Date.now() - ttlMs
  const alive = [...entries].filter(([, at]) => at > floor)

  if (alive.length > MAX_ENTRIES) {
    alive.sort((a, b) => b[1] - a[1])
    alive.length = MAX_ENTRIES
  }

  return new Map(alive)
}

function rebuildSnapshot(entries: Map<string, number>): void {
  // Objeto nuevo solo cuando el mapa muta: `getSnapshot` debe devolver la misma
  // referencia entre mutaciones o `useSyncExternalStore` entra en bucle.
  snapshot = {
    at: (kind, id) => (id ? (entries.get(entryKey(kind, id)) ?? null) : null),
    lastAt: (kind) => {
      const prefix = `${kind}:`
      let max: number | null = null
      for (const [key, at] of entries) {
        if (key.startsWith(prefix) && (max === null || at > max)) {
          max = at
        }
      }
      return max
    },
  }
}

function load(): Map<string, number> {
  if (cache) {
    return cache
  }

  const key = storageKey()
  if (typeof window === 'undefined' || !key) {
    cache = new Map()
    rebuildSnapshot(cache)
    return cache
  }

  let entries = new Map<string, number>()
  try {
    const raw = window.localStorage.getItem(key)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(
          parsed as Record<string, unknown>,
        )) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            entries.set(k, v)
          }
        }
      }
    }
  } catch {
    // JSON corrupto o storage bloqueado (modo privado): historial vacío.
    entries = new Map()
  }

  cache = prune(entries)
  rebuildSnapshot(cache)
  return cache
}

function persist(entries: Map<string, number>): void {
  const key = storageKey()
  if (typeof window === 'undefined' || !key) {
    return
  }
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify(Object.fromEntries(entries)),
    )
  } catch {
    // Cuota llena o storage deshabilitado: la marca vive en memoria y basta.
  }
}

function notify(): void {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): VisitedSnapshot {
  load()
  return snapshot
}

function getServerSnapshot(): VisitedSnapshot {
  return EMPTY_SNAPSHOT
}

/**
 * Fija el perfil dueño del historial. Lo llama `ProfileProvider` en el cuerpo
 * del render (no en un efecto): los efectos corren hijo→padre, así que un
 * efecto dejaría a las cards leyendo el scope equivocado en el primer commit.
 *
 * Por eso el aviso a los suscriptores va en un microtask: notificar de forma
 * sincrónica durante el render de otro componente es ilegal en React.
 */
export function setVisitedScope(profileId: string | null): void {
  // En el server el módulo es estado compartido entre requests concurrentes, y
  // acá no hay nada que leer igual (`getServerSnapshot` siempre va vacío): no
  // tocarlo evita que dos usuarios se pisen el scope durante el SSR.
  if (typeof window === 'undefined' || scope === profileId) {
    return
  }
  scope = profileId
  cache = null
  snapshot = EMPTY_SNAPSHOT
  if (listeners.size > 0) {
    queueMicrotask(notify)
  }
}

/** Marca un ítem como visitado. Idempotente salvo por el timestamp. */
export function markVisited(
  kind: VisitedKind,
  id: string | null | undefined,
): void {
  if (!id || typeof window === 'undefined' || !storageKey()) {
    return
  }
  const entries = new Map(load())
  entries.set(entryKey(kind, id), Date.now())
  cache = prune(entries)
  rebuildSnapshot(cache)
  persist(cache)
  notify()

  // Optimista: la marca ya se pintó arriba. El upsert va por detrás, sin
  // esperarlo nunca — un fallo (offline, error del servidor) no debe romper
  // la navegación, así que se traga en silencio (ya loguea adentro).
  void upsertVisited(kind, id).catch(() => {})
}

/**
 * Mezcla el historial que trajo el servidor (`@/lib/visited-queries`) dentro
 * del caché local, y actualiza la ventana de vigencia configurada.
 *
 * Toma el MÁXIMO timestamp por clave: nunca pisa hacia atrás una marca
 * optimista local más reciente que el snapshot del servidor (p.ej. un
 * `markVisited` que ocurrió mientras el upsert todavía no llegaba a la BD).
 * Es seguro llamarla en cada render de `ProfileProvider` — sólo persiste y
 * notifica si el resultado realmente cambió.
 *
 * Se llama en el **cuerpo del render**, igual que `setVisitedScope`: un
 * efecto dejaría a las cards leyendo datos viejos en el primer commit. Por lo
 * mismo, el aviso a los suscriptores va en un microtask: notificar de forma
 * sincrónica durante el render de otro componente es ilegal en React.
 */
export function hydrateVisited(
  profileId: string,
  entries: Record<string, number>,
  ttlHours: number,
): void {
  if (typeof window === 'undefined' || scope !== profileId) {
    return
  }

  const nextTtlMs = ttlHours * 60 * 60 * 1000
  // Si un admin acortó la ventana, hay que repodar aunque ninguna entrada
  // haya cambiado: el merge de abajo sólo agrega/actualiza, nunca resta, así
  // que sin este chequeo las marcas vencidas por la ventana nueva se
  // quedarían en el caché hasta el próximo `markVisited`.
  let changed = nextTtlMs !== ttlMs
  ttlMs = nextTtlMs

  const current = load()
  const merged = new Map(current)
  for (const [key, at] of Object.entries(entries)) {
    const existing = merged.get(key)
    if (existing === undefined || at > existing) {
      merged.set(key, at)
      changed = true
    }
  }
  if (!changed) {
    return
  }

  cache = prune(merged)
  rebuildSnapshot(cache)
  persist(cache)
  if (listeners.size > 0) {
    queueMicrotask(notify)
  }
}

/** Borra todo el historial del perfil activo. */
export function clearVisited(): void {
  const key = storageKey()
  cache = new Map()
  rebuildSnapshot(cache)
  if (typeof window !== 'undefined' && key) {
    try {
      window.localStorage.removeItem(key)
    } catch {
      // Nada que hacer: la caché en memoria ya quedó vacía.
    }
  }
  notify()
}

// Dos pestañas abiertas en el mismo listado no deben desincronizarse.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === storageKey()) {
      cache = null
      snapshot = EMPTY_SNAPSHOT
      notify()
    }
  })
}

/**
 * Lee todo el historial de una vez. Es lo que usa el contenedor de un listado:
 * no se puede llamar un hook dentro de un `.map()`, así que el padre lee el
 * snapshot y baja `visitedAt` por props a cada card.
 */
export function useVisitedSnapshot(): VisitedSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)
}

/** Un solo ítem. Para drawers y detalles, donde no hay `.map()`. */
export function useVisitedAt(
  kind: VisitedKind,
  id: string | null | undefined,
): number | null {
  const read = useCallback(() => getSnapshot().at(kind, id), [kind, id])
  return useSyncExternalStore(subscribe, read, () => null)
}

/** El más reciente visitado de un kind (derivado). Nada lo consume todavía. */
export function useLastVisitedAt(kind: VisitedKind): number | null {
  const read = useCallback(() => getSnapshot().lastAt(kind), [kind])
  return useSyncExternalStore(subscribe, read, () => null)
}
