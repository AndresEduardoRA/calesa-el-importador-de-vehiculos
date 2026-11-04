/**
 * La pareja 20/40 pies de una Compra dealer USA, vista desde los listados (docs/dealer-pareja.md §6.2, §6.3).
 *
 * Los listados ordenan por `created_at desc, dealer_pair_id desc nulls last, dealer_container asc, id desc`
 * (`queries/quote-list-order.ts`): las dos filas de una pareja comparten `created_at` y `dealer_pair_id`, así que
 * quedan **contiguas, la de 20 primero**. Se pagina por desplazamiento, y un corte de página puede caer en medio de
 * una pareja: `keepPairsTogether` la arregla sin cursor, moviendo a lo sumo una fila hacia cada lado.
 */

export const DEALER_CONTAINERS = [20, 40] as const

/** El rótulo corto de un contenedor dealer («20 pies»); `null` si la cotización no tiene contenedor. */
export function dealerContainerLabel(
  container: number | null | undefined,
): string | null {
  return container === 20 || container === 40 ? `${container} pies` : null
}

/**
 * El rótulo de una cotización en los lugares que la citan por nombre (el selector de «referenciar» del chat, la burbuja
 * de la ficha en la conversación y la cita de una respuesta): `Título · 20 pies`. El contenedor se agrega **sólo a las
 * dealer en pareja**, donde las dos versiones comparten título y cliente y sin él no se distinguirían; una dealer suelta
 * y los otros orígenes salen como siempre.
 */
export function quoteReferenceLabel(q: {
  title: string | null
  lead_name: string | null
  dealer_container?: number | null | undefined
  dealer_pair_id?: string | null | undefined
}): string {
  const base = q.title ?? q.lead_name ?? 'Cotización'
  const container =
    q.dealer_pair_id != null ? dealerContainerLabel(q.dealer_container) : null
  return container ? `${base} · ${container}` : base
}

/**
 * Las filas que hay que leer para una página: la de `from - 1` (si existe) y la de `from + size`, además de las
 * `size` de la página. Índices inclusivos, como `.range(start, end)` de PostgREST y `slice(start, end + 1)`.
 */
export function pairWindow(
  from: number,
  size: number,
): { start: number; end: number } {
  return { start: Math.max(0, from - 1), end: from + size }
}

/**
 * Ajusta una página para que ninguna pareja quede partida entre dos.
 *
 * `window` son las filas leídas con `pairWindow(from, size)`: desde `from - 1` (si `from > 0`) hasta `from + size`.
 * Devuelve las de la página, de `size - 1` a `size + 1`:
 *
 * - si la última fila de la página es el 20 de una pareja cuyo 40 viene después (la fila `from + size`), **pasa a
 *   la página siguiente**;
 * - si la fila `from - 1` es el 20 del 40 que abre la página, **se antepone**.
 *
 * Las dos reglas son simétricas: lo que la página N suelta al final es lo que la N+1 antepone, así que cada fila
 * aparece exactamente en una página y el total sigue contando filas. Se compara el `dealer_pair_id` de las
 * vecinas, no el contenedor: con un filtro que deja una sola fila de la pareja (la de 40, por ejemplo) no hay
 * vecina con su mismo id y no se mueve nada. La última página nunca queda vacía: sólo se suelta una fila hacia
 * adelante si hay otra después.
 */
export function keepPairsTogether<T>(
  window: readonly T[],
  {
    from,
    size,
    pairOf,
  }: { from: number; size: number; pairOf: (row: T) => string | null },
): T[] {
  const hasPrevious = from > 0
  const offset = hasPrevious ? 1 : 0
  const previous = hasPrevious ? window[0] : undefined
  const page = window.slice(offset, offset + size)
  const next = window[offset + size]

  const first = page[0]
  const last = page.at(-1)

  const opensMidPair =
    previous !== undefined &&
    first !== undefined &&
    pairOf(previous) !== null &&
    pairOf(previous) === pairOf(first)
  const closesMidPair =
    next !== undefined &&
    last !== undefined &&
    pairOf(last) !== null &&
    pairOf(last) === pairOf(next)

  const rows = closesMidPair ? page.slice(0, -1) : page
  return opensMidPair && previous !== undefined ? [previous, ...rows] : rows
}

/**
 * La otra mitad de la pareja de `row` entre `pool` (la página, más las hermanas hidratadas); `null` si la
 * cotización es suelta o la hermana no está en `pool`.
 */
export function pairSiblingOf<
  T extends { id: string; dealer_pair_id?: string | null },
>(row: T, pool: readonly T[]): T | null {
  const pairId = row.dealer_pair_id ?? null
  if (pairId === null) {
    return null
  }
  return (
    pool.find(
      (r) => r.id !== row.id && (r.dealer_pair_id ?? null) === pairId,
    ) ?? null
  )
}
