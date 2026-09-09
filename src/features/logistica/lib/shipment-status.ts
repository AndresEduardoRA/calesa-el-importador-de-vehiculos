import type { ShipmentStatus } from '../types'

/**
 * El estado de un embarque, en un solo lugar.
 *
 * Hasta el rediseño de `docs/rediseno/logistica.dc.html` la etiqueta vivía
 * duplicada en `shipment-card.tsx` (con un `STATUS_STYLE` que reimplementaba
 * a mano los colores de `badge-copper`/`badge-pine`, la regla que
 * `CLAUDE.md` prohíbe) y en `shipment-data-card.tsx` (`STATUS_LABEL` suelto).
 * Quedan acá los tres derivados que las dos superficies —y la lista— necesitan
 * del mismo estado: la etiqueta, la píldora y el avance de la barra de
 * progreso del card.
 */

export const SHIPMENT_STATUS_LABEL: Record<ShipmentStatus, string> = {
  planned: 'Planificado',
  in_transit: 'En tránsito',
  arrived: 'Arribado',
  closed: 'Cerrado',
}

/** La píldora del estado. `planned`/`closed` van sin color a propósito — ver
 *  la regla de `badge*` en `CLAUDE.md`: el estado por defecto no lleva
 *  semántico, solo lo llevan tránsito (informativo) y arribado (positivo). */
export function shipmentStatusBadgeClass(status: ShipmentStatus): string {
  if (status === 'in_transit') {
    return 'badge badge-copper'
  }
  if (status === 'arrived') {
    return 'badge badge-pine'
  }
  return 'badge'
}

export interface ShipmentProgress {
  /** Ancho de la barra, calcado del prototipo (`EST_EMB`): un embarque
   *  planificado ya arrancó (6%), no está en cero. */
  pct: string
  /** El color del track y del punto — un hue base, porque es relleno, no
   *  texto (la regla `-ink` de `CLAUDE.md` no aplica acá). */
  colorVar: string
}

const SHIPMENT_PROGRESS: Record<ShipmentStatus, ShipmentProgress> = {
  planned: { pct: '6%', colorVar: 'var(--color-line-strong)' },
  in_transit: { pct: '52%', colorVar: 'var(--color-copper)' },
  arrived: { pct: '88%', colorVar: 'var(--color-pine)' },
  closed: { pct: '100%', colorVar: 'var(--color-line-strong)' },
}

export function shipmentProgress(status: ShipmentStatus): ShipmentProgress {
  return SHIPMENT_PROGRESS[status]
}
