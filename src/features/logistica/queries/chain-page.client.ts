import type { ChainGroup } from '../lib/chain-groups'

export interface ChainPageResult {
  groups: ChainGroup[]
  total: number
}

/**
 * Una página posterior de La cadena, desde el browser.
 *
 * Va contra `/api/logistica/chain` y no contra PostgREST con
 * `@/lib/supabase/client` — a diferencia del resto de los `*.client.ts` de
 * esta feature — por la misma razón que tenía `board-column.client.ts`, que
 * G11 retiró con el tablero: la elección de relación
 * (`logistics_vehicles` vs. `_scoped`) se decide contra el rol
 * real en el servidor y no puede quedar del lado del cliente. Acá la request
 * lleva un número de página y los filtros activos; su tamaño no depende de
 * cuántos vehículos haya.
 *
 * Devuelve el error como excepción para que el pie de la tabla pueda
 * distinguir «falló» de «no hay más», que sin esto se ven igual.
 */
export async function fetchChainPage({
  page,
  filterQuery,
  signal,
}: {
  page: number
  /** Query string completo de la pantalla, con `?` o vacío. */
  filterQuery: string
  signal?: AbortSignal
}): Promise<ChainPageResult> {
  const params = new URLSearchParams(filterQuery)
  params.set('page', String(page))
  const res = await fetch(`/api/logistica/chain?${params.toString()}`, {
    ...(signal ? { signal } : {}),
  })
  if (!res.ok) {
    const body: unknown = await res.json().catch(() => null)
    const message =
      body && typeof body === 'object' && 'error' in body
        ? String((body as { error: unknown }).error)
        : 'No se pudieron cargar más vehículos.'
    throw new Error(message)
  }
  return (await res.json()) as ChainPageResult
}
