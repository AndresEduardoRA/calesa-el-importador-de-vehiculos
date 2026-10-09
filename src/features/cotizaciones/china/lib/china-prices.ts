import type { ChinaInputs } from '@/features/cotizaciones/china/lib/build-quote-china'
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
