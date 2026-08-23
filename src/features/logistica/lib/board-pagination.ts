import type { BoardVehicle } from '../types'

/** Vehículos que trae cada página de una columna del tablero. */
export const BOARD_COLUMN_PAGE_SIZE = 25

/**
 * Techo duro de tarjetas por columna (§2.1.3), incluida la primera página: a
 * partir de acá el tablero deja de crecer y deriva a la lista paginada por el
 * link "Ver todos". No es una optimización sino un límite de diseño — el
 * tablero es para ver qué está trabado, no para recorrer 300 vehículos.
 *
 * Vive en `lib/` y no junto a la query porque lo necesitan las tres puntas:
 * el Server Component que trae la página 0, el route handler que valida el
 * tope, y el componente cliente que decide si sigue mostrando "Cargar más".
 * `queries/operations-board.ts` es `server-only` y no puede importarse desde
 * el browser.
 */
export const BOARD_COLUMN_MAX = 100

/** Última página (0-based) que el techo permite pedir. */
export const BOARD_COLUMN_LAST_PAGE =
  Math.ceil(BOARD_COLUMN_MAX / BOARD_COLUMN_PAGE_SIZE) - 1

/**
 * Tarjetas visibles de una columna: la página 0 (espejo del servidor) más las
 * páginas que el usuario haya cargado. Descarta de las cargadas cualquier id
 * que ya esté en la página 0 — tras un `router.refresh()` un vehículo puede
 * haber subido a la primera página, y sin esto se vería dos veces.
 */
export function mergeColumnCards(
  firstPage: BoardVehicle[] | undefined,
  loadedPages: BoardVehicle[] | undefined,
): BoardVehicle[] {
  const first = firstPage ?? []
  if (!loadedPages || loadedPages.length === 0) {
    return first
  }
  const seen = new Set(first.map((v) => v.id))
  return [...first, ...loadedPages.filter((v) => !seen.has(v.id))]
}

/**
 * Poda las páginas cargadas contra un juego fresco de primeras páginas del
 * servidor: saca los vehículos que ahora aparecen en la página 0 de cualquier
 * columna (se movieron, o subieron por antigüedad). Así lo que el usuario
 * cargó sobrevive a un refresh —arrastrar una tarjeta no colapsa las columnas
 * que venía explorando— sin quedar mostrando filas duplicadas o en la fase
 * equivocada.
 */
export function pruneLoadedPages(
  loaded: Record<string, BoardVehicle[]>,
  firstPages: Record<string, BoardVehicle[]>,
): Record<string, BoardVehicle[]> {
  const inFirstPages = new Set(
    Object.values(firstPages).flatMap((list) => list.map((v) => v.id)),
  )
  const next: Record<string, BoardVehicle[]> = {}
  for (const [stateId, list] of Object.entries(loaded)) {
    const kept = list.filter((v) => !inFirstPages.has(v.id))
    if (kept.length > 0) {
      next[stateId] = kept
    }
  }
  return next
}
