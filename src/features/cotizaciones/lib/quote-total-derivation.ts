import type { QuoteComputed } from '@/features/cotizaciones/usa/lib/build-quote-usa'
import type { ChinaComputed } from '@/features/cotizaciones/china/lib/build-quote-china'

/**
 * Los dos subtotales que el motor no expone como campo propio, definidos una
 * sola vez acá — los consumen tanto `formula-grid.tsx` (filas
 * `usa_side_costs`/`china_side_costs` de la grilla, ver
 * `configuracion/lib/quote-formula-rows.ts`) como el panel "Totales".
 */

/**
 * Lo que se paga del lado de Estados Unidos. El motor no lo expone: sale de
 * restarle al total en dólares los impuestos y la póliza.
 */
export function usaSideCosts(computed: QuoteComputed): number {
  return (
    computed.computed_total_usd -
    computed.computed_tax_total -
    computed.computed_policy
  )
}

/**
 * Lo que se paga al paralelo en China: los gastos (`parallel_total`) más la
 * compra, que también se paga al paralelo (ver `total_bob` en
 * `build-quote-china.ts`).
 */
export function chinaSideCosts(computed: ChinaComputed): number {
  return computed.parallel_total + computed.snapshot.purchase_china
}
