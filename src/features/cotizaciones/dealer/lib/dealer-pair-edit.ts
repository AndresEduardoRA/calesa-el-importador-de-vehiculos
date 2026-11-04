import type { DealerContainer } from '@/features/cotizaciones/dealer/lib/build-quote-dealer'

/**
 * La pareja 20/40 de una Compra dealer USA tal como la necesita el editor
 * (`/cotizaciones/[id]/editar`, docs/dealer-pareja.md §3.3 y §3.4): lo que cambia
 * con el contenedor, el destino y el token de versión del RPC.
 */
export interface DealerPairEditRow {
  id: string
  dealer_container: number | null
  transport: number
  hybrid_export_cost: number
  dealer_destination: string | null
  updated_at: string
}

export interface DealerPairForEdit {
  pairId: string
  rows: Record<DealerContainer, DealerPairEditRow>
  /**
   * El token de `p_expected_updated_at`: el mayor `updated_at` de las dos filas,
   * **como string** tal cual salió de la base. Un `Date` de JavaScript pierde los
   * microsegundos y cada guardado volvería con 409. Las dos filas lo comparten
   * (se escriben en una misma transacción), así que en la práctica son iguales.
   */
  updatedAt: string
}

/**
 * El mayor de dos `timestamptz` como los devuelve PostgREST (siempre en UTC, con
 * la fracción sin ceros a la derecha): comparados como texto ordenan igual que
 * como instantes, porque tras los segundos el terminador (`+`, `Z`) pesa menos
 * que cualquier dígito y que el `.` de la fracción.
 */
export function latestTimestamp(a: string, b: string): string {
  return a >= b ? a : b
}

/**
 * Arma la pareja a partir de las filas que devolvió `.eq('dealer_pair_id', …)`.
 * `null` si no son exactamente un 20 y un 40: el trigger diferido lo impide, así
 * que sería un dato corrupto, y el editor no tiene con qué guardarlo.
 */
export function buildDealerPairForEdit(
  pairId: string,
  rows: readonly DealerPairEditRow[],
): DealerPairForEdit | null {
  const r20 = rows.find((r) => r.dealer_container === 20)
  const r40 = rows.find((r) => r.dealer_container === 40)
  if (rows.length !== 2 || !r20 || !r40) {
    return null
  }
  return {
    pairId,
    rows: { 20: r20, 40: r40 },
    updatedAt: latestTimestamp(r20.updated_at, r40.updated_at),
  }
}
