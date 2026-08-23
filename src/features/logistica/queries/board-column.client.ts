import type { BoardVehicle } from '../types'

/** Lo que devuelve una página de columna: espeja `BoardColumnPage` del
 *  servidor (`queries/operations-board.ts`), que es quien la produce. */
export interface BoardColumnPageResult {
  vehicles: BoardVehicle[]
  total: number
  blockedReasons: Record<string, Record<string, string>>
}

/**
 * Una página más de UNA columna del tablero, pedida desde el browser cuando
 * el usuario toca "Cargar más". Fetch on-demand, mismo espíritu que
 * `shipment-detail.client.ts`: lo que no se pide no viaja.
 *
 * A diferencia del resto de los `*.client.ts` de esta feature, no va contra
 * PostgREST con `@/lib/supabase/client` sino contra
 * `/api/logistica/board-column`. La razón está en el comentario de ese route
 * handler y es de alcance, no de comodidad: el recorte por asesor no lo hace
 * la RLS de `vehicles` sino la elección de relación
 * (`logistics_vehicles_scoped` vs. `logistics_vehicles`, `20260823120000`), y
 * esa decisión se toma contra el rol real en el servidor — no puede quedar del
 * lado del cliente. Acá la request lleva un uuid de fase, un número de página
 * y los filtros activos; su tamaño no depende de cuántos vehículos haya.
 *
 * Devuelve el error como excepción para que la columna que la pidió pueda
 * mostrarlo en su propio recuadro sin tumbar al resto del tablero.
 */
export async function fetchBoardColumnPage({
  stateId,
  page,
  filterQuery,
  signal,
}: {
  stateId: string
  /** 0-based. La página 0 la trae el Server Component; acá se piden 1..N. */
  page: number
  /** Query string del filtro activo, con `?` o vacío
   *  (`buildLogisticsQueryString`). */
  filterQuery: string
  signal?: AbortSignal
}): Promise<BoardColumnPageResult> {
  const params = new URLSearchParams(filterQuery)
  params.set('state', stateId)
  params.set('page', String(page))

  const res = await fetch(`/api/logistica/board-column?${params.toString()}`, {
    ...(signal ? { signal } : {}),
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string
    } | null
    throw new Error(body?.error ?? 'No se pudo cargar más vehículos.')
  }
  return (await res.json()) as BoardColumnPageResult
}
