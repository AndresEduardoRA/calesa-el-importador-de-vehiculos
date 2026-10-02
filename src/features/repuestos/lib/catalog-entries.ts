import type { PartsCatalogEntry } from '../types'

/** Activos primero, desactivados después; cada grupo por `sort_order` y, a
 *  igual orden, por nombre. */
export function splitEntries(entries: readonly PartsCatalogEntry[]): {
  active: PartsCatalogEntry[]
  inactive: PartsCatalogEntry[]
} {
  const sorted = [...entries].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es'),
  )
  return {
    active: sorted.filter((e) => e.isActive),
    inactive: sorted.filter((e) => !e.isActive),
  }
}

/**
 * Con quién intercambia lugar un valor al subirlo o bajarlo: su vecino entre
 * los **activos** (los desactivados no se reordenan, así que no pueden ser
 * vecinos). `null` si ya está en el borde o no es un activo.
 */
export function swapNeighborId(
  active: readonly PartsCatalogEntry[],
  id: string,
  direction: 'up' | 'down',
): string | null {
  const index = active.findIndex((e) => e.id === id)
  if (index < 0) {
    return null
  }
  const neighbor = active[direction === 'up' ? index - 1 : index + 1]
  return neighbor?.id ?? null
}

/** ¿Cuántos catálogos tienen al menos un valor activo? Para la guía del
 *  estado vacío de `/repuestos`. */
export function countLoadedCatalogs(
  catalogs: readonly { entries: readonly PartsCatalogEntry[] }[],
): number {
  return catalogs.filter((c) => c.entries.some((e) => e.isActive)).length
}
