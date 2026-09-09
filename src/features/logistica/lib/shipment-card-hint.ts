import { boliviaDateKey } from '@/lib/dates'
import type { ShipmentListItem } from '../types'
import { dayDiff } from './inbox-buckets'

export type ShipmentCardTone = 'accion' | 'alerta' | 'aviso' | 'muted'

export interface ShipmentCardHint {
  text: string
  tone: ShipmentCardTone
  cta: string
}

/** El color de texto de cada tono — siempre un `-ink`, nunca el hue base
 *  (regla de `CLAUDE.md`). */
export const SHIPMENT_CARD_TONE_CLASS: Record<ShipmentCardTone, string> = {
  accion: 'text-(--color-copper-ink)',
  alerta: 'text-(--color-rust-ink)',
  aviso: 'text-(--color-amber-ink)',
  muted: 'text-(--color-ink-faint)',
}

/**
 * La fila «qué falta / cta» de la card del prototipo, para el listado.
 *
 * **No es `getEntityVehiclesReadiness` agregado por embarque.** Esa función
 * ya existe y es la fuente real de "cuántos pueden avanzar", pero corre por
 * vehículo (transiciones + documentos aprobados): agregarla para hasta 20
 * embarques en cada carga de la lista multiplicaría esas consultas por
 * embarque, para una card que hoy solo necesita un indicio, no el motivo
 * exacto. La página de detalle sigue siendo la que calcula el número preciso
 * (`readyCount`/`blockedCount`) — acá se cae ese dato y se usa lo que la
 * lista sí trae barato: `status`, `vehicleCount` y `eta`.
 */
export function shipmentCardHint(
  shipment: Pick<ShipmentListItem, 'status' | 'vehicleCount' | 'eta'>,
  today: string,
): ShipmentCardHint {
  if (shipment.status !== 'closed' && shipment.vehicleCount === 0) {
    return { text: 'Sin vehículos asignados', tone: 'aviso', cta: 'Armar' }
  }

  if (shipment.status === 'in_transit') {
    if (shipment.eta == null) {
      return { text: 'Sin ETA cargada', tone: 'aviso', cta: 'Ver' }
    }
    // `dayDiff(etaKey, today)`: positivo = la ETA ya pasó hace `d` días
    // (mismo signo que `faltaFor()` en `inbox-buckets.ts` para el bucket
    // `embarque-por-cerrar` — es el mismo hecho, dicho en la misma dirección).
    const d = dayDiff(boliviaDateKey(shipment.eta), today)
    if (d > 0) {
      return {
        text: `ETA vencida hace ${d} d, sin confirmar`,
        tone: 'alerta',
        cta: 'Ver',
      }
    }
    if (d === 0) {
      return {
        text: 'La ETA es hoy, sin arribo confirmado',
        tone: 'alerta',
        cta: 'Ver',
      }
    }
    return { text: `ETA en ${-d} d`, tone: 'aviso', cta: 'Ver' }
  }

  if (shipment.status === 'arrived') {
    return {
      text: 'Arribado: revisar vehículos y documentos',
      tone: 'accion',
      cta: 'Abrir',
    }
  }

  if (shipment.status === 'planned') {
    return {
      text: `${shipment.vehicleCount} ${shipment.vehicleCount === 1 ? 'vehículo' : 'vehículos'} asignados`,
      tone: 'muted',
      cta: 'Ver',
    }
  }

  return { text: 'Cerrado', tone: 'muted', cta: 'Ver' }
}
