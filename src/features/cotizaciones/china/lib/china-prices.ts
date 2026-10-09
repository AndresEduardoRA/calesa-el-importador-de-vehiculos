import {
  chinaPurchase,
  type ChinaInputs,
} from '@/features/cotizaciones/china/lib/build-quote-china'
import type { ChinaPrefill } from '@/features/cotizaciones/china/types'

/**
 * MSRP y compra del cotizador China, que son dos datos: el MSRP (`fob_or_msrp`)
 * es la base de la póliza y la compra (`purchase_china`) es lo que se paga.
 * `purchase_china: null` = vinculada, la compra vale el MSRP. Son las únicas
 * transiciones del par; el motor lee el resultado con `chinaPurchase`.
 */
type Prices = Pick<ChinaInputs, 'fob_or_msrp' | 'purchase_china'>

/**
 * El par con el que arranca el wizard. Arranca desvinculado sólo si el MSRP del
 * prefill difiere de la compra; sin `msrp` (cotización anterior, o con ambos
 * iguales) o sin compra, queda vinculado.
 */
export function chinaPricesFromPrefill(
  prefill: Pick<ChinaPrefill, 'purchase_china' | 'msrp'> | undefined,
): Prices {
  const purchase = prefill?.purchase_china
  const msrp = prefill?.msrp
  if (purchase !== undefined && msrp !== undefined && msrp !== purchase) {
    return { fob_or_msrp: msrp, purchase_china: purchase }
  }
  return { fob_or_msrp: purchase ?? msrp ?? 0, purchase_china: null }
}

/**
 * Escribe el MSRP sin tocar el vínculo: vinculada, la compra lo sigue; si no,
 * la compra no se mueve. Es lo que hace el «No» del modal de la póliza.
 */
export function withMsrp<T extends Prices>(state: T, msrp: number): T {
  return { ...state, fob_or_msrp: msrp }
}

/** Escribe la compra y la desvincula: desde acá mover la compra no mueve la póliza. */
export function withPurchase<T extends Prices>(state: T, purchase: number): T {
  return { ...state, purchase_china: purchase }
}

/**
 * Edición de la celda MSRP, respuesta «Sí» (afecta a la compra): MSRP nuevo y la
 * compra vuelve a quedar vinculada, o sea vale el MSRP. Es lo que hacía la
 * celda antes de preguntar.
 */
export function withMsrpLinkedPurchase<T extends Prices>(
  state: T,
  msrp: number,
): T {
  return { ...state, fob_or_msrp: msrp, purchase_china: null }
}

/**
 * Edición de la celda MSRP, respuesta «No» (no afecta a la compra): MSRP nuevo
 * y la compra se queda con el valor que tenía en este momento. Vinculada, pasa
 * a ser esa cifra fija; ya desvinculada, no se toca. La póliza por fórmula
 * sigue al MSRP nuevo y la manual no cambia (lo resuelve el motor).
 */
export function withMsrpFrozenPurchase<T extends Prices>(
  state: T,
  msrp: number,
): T {
  return {
    ...state,
    fob_or_msrp: msrp,
    purchase_china: chinaPurchase(state),
  }
}
