// Constantes de paginación/búsqueda de `/actividad`. Viven fuera de
// `queries/audit-log.ts` (server-only) a propósito: `ActividadScreen`
// ('use client') necesita `SEARCH_CAP` para el aviso de tope, y un import de
// valor (no de tipo) desde un módulo `server-only` rompe el build.
export const PAGE_SIZE = 10
export const SEARCH_CAP = 500
