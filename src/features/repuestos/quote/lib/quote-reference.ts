/**
 * La referencia lateral del cotizador (las columnas I a Q de la planilla), sólo de
 * lectura y siempre sobre la foto de la cotización: la tabla de tramos de logística, los
 * tamaños de caja estándar y las cajas por tipo de pieza, en la moneda de la cotización.
 * Puro: sin I/O ni React.
 */

import { formatMoney } from '../../lib/item-format'
import type { QuoteSnapshot } from './quote-snapshot'

export interface ReferenceBracket {
  /** «0 – 100», «> 100 – 300». */
  label: string
  amount: number
}

/** Los números de un límite sin ceros de más: «100», «100,5». */
function bound(n: number): string {
  return new Intl.NumberFormat('es-BO', { maximumFractionDigits: 2 }).format(n)
}

/**
 * Los tramos como los muestra la planilla. El límite superior es del tramo y el más
 * bajo incluye además su límite inferior, así que el primero dice «0 – 100» y los
 * siguientes «> 100 – 300» (más de 100 y hasta 300): exacto aun con costos con
 * decimales, que «101 – 300» no sería.
 */
export function referenceBrackets(snapshot: QuoteSnapshot): ReferenceBracket[] {
  const sorted = [...snapshot.brackets].sort((a, b) => a.minCost - b.minCost)
  return sorted.map((b, index) => ({
    label:
      index === 0
        ? `${bound(b.minCost)} – ${bound(b.maxCost)}`
        : `> ${bound(b.minCost)} – ${bound(b.maxCost)}`,
    amount: b.amount,
  }))
}

export interface ReferenceBoxRate {
  partTypeId: string
  partTypeName: string
  amount: number
}

/** Las cajas por tipo, por nombre del tipo. */
export function referenceBoxRates(snapshot: QuoteSnapshot): ReferenceBoxRate[] {
  return [...snapshot.boxRates].sort((a, b) =>
    a.partTypeName.localeCompare(b.partTypeName, 'es'),
  )
}

/** Un monto de la referencia, con dos decimales como el resto de la hoja. */
export function referenceAmount(n: number): string {
  return formatMoney(n)
}
