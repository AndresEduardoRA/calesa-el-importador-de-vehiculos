/**
 * Cálculo de rango de la paginación del listado de leads. Puro (sin I/O), a
 * propósito separado de `queries/leads-list.ts` (que importa `server-only`):
 * así se puede testear sin arrastrar ese import.
 */

/** Tamaño de lote de la carga progresiva del listado. */
export const LEADS_LIST_PAGE_SIZE = 50

/**
 * Techo del salto de una sola consulta (restaurar posición al volver de "Ver
 * página completa", ver `loadLeadsUpToPage` en `actions.ts`): evita traer un
 * rango arbitrariamente grande si el usuario scrolleó muchísimo antes de
 * abrir el detalle. Se cuenta en páginas, así que va atado a
 * `LEADS_LIST_PAGE_SIZE`: con lotes de 50, 20 páginas son 1000 filas en una
 * sola consulta — el techo real que se quiso poner.
 */
export const LEADS_LIST_MAX_JUMP_PAGES = 20

/**
 * Rango `[from, to]` (inclusive, base 0) para pedir de una sola vez desde
 * `page` hasta `toPage`, capado a `LEADS_LIST_MAX_JUMP_PAGES` páginas de
 * ancho. Sin `toPage` es exactamente el rango de una sola página (mismo
 * comportamiento que antes de que existiera el salto).
 *
 * `page` en el resultado es la última página **realmente** cubierta —puede
 * ser menor a `toPage` si el salto se capó— para que el llamante sepa desde
 * dónde seguir con la paginación incremental normal.
 */
export function buildLeadsListRange(
  page: number,
  toPage?: number,
): { from: number; to: number; page: number } {
  const safePage = Number.isFinite(page) ? Math.max(1, Math.trunc(page)) : 1
  const requestedToPage =
    toPage != null && Number.isFinite(toPage)
      ? Math.max(safePage, Math.trunc(toPage))
      : safePage
  const cappedToPage = Math.min(
    requestedToPage,
    safePage + LEADS_LIST_MAX_JUMP_PAGES - 1,
  )
  return {
    from: (safePage - 1) * LEADS_LIST_PAGE_SIZE,
    to: cappedToPage * LEADS_LIST_PAGE_SIZE - 1,
    page: cappedToPage,
  }
}
