/**
 * El orden de los listados de cotizaciones, en un solo lugar (docs/dealer-pareja.md §6.1).
 *
 *   created_at desc, dealer_pair_id desc nulls last, dealer_container asc, id desc
 *
 * - `created_at desc`: lo más reciente primero, como siempre.
 * - `dealer_pair_id desc nulls last` + `dealer_container asc`: las dos filas de una pareja dealer comparten
 *   `created_at` (nacen en el mismo INSERT y el trigger lo exige), así que quedan contiguas y la de 20 pies primero.
 *   Las cotizaciones sueltas (`dealer_pair_id` NULL) van detrás de las parejas del mismo instante.
 * - `id desc`: desempate determinista para los cuatro orígenes, que antes no tenían ninguno (dos páginas del
 *   mismo listado podían repetir o saltar una fila empatada).
 *
 * Es el mismo sentido que `quotes_list_order_idx` (migración 20261104130000): si cambia uno cambia el otro, o
 * el planificador agrega un Incremental Sort y la página 1 vuelve a leer de más. Sin `server-only`: lo usan las
 * lecturas del navegador (`*.client.ts`) y las del servidor.
 */

interface Orderable<T> {
  order: (
    column: string,
    options?: { ascending?: boolean; nullsFirst?: boolean },
  ) => T
}

export function applyQuoteListOrder<T extends Orderable<T>>(query: T): T {
  return query
    .order('created_at', { ascending: false })
    .order('dealer_pair_id', { ascending: false, nullsFirst: false })
    .order('dealer_container', { ascending: true })
    .order('id', { ascending: false })
}
