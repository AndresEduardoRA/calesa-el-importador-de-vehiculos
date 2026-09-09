import { fmtDate } from '@/lib/dates'
import type {
  AdminAlertRow,
  AdminAlertSignal,
} from '@/features/dashboard/queries/admin-operations'
import type { AdminQueueNotification } from '@/features/dashboard/queries/admin-queue-notifications'
import { reminderBucket } from './reminder-bucket'

/**
 * Mismo mapa que `logistica/components/shipment-card.tsx` y
 * el resumen del embarque, donde ya estaba duplicado. No se importa
 * de ninguno de los dos porque son componentes de otra feature y esto es un
 * helper puro; unificar los tres en `logistica/lib` es un follow-up que toca
 * esa feature y queda fuera de este trabajo.
 */
const SHIPMENT_STATUS_LABEL: Record<string, string> = {
  planned: 'Planificado',
  in_transit: 'En tránsito',
  arrived: 'Arribado',
  closed: 'Cerrado',
}

const AFORO_LABEL: Record<string, string> = {
  green: 'Aforo verde',
  yellow: 'Aforo amarillo',
  red: 'Aforo rojo',
}

/** Texto de una señal, listo para UI. Fechas en horario Bolivia (`fmtDate`). */
export function signalLabel(signal: AdminAlertSignal): string {
  switch (signal.kind) {
    case 'blocked':
      return signal.reasons.join(' · ')
    case 'stale':
      return `${signal.days} días en el estado (límite ${signal.threshold})`
    case 'eta_due':
      return `Llega el ${fmtDate(signal.eta)}`
    case 'tax_due': {
      const bucket = reminderBucket(signal.dueDate)
      if (bucket === 'vencido') {
        return `Tributos vencidos el ${fmtDate(signal.dueDate)}`
      }
      if (bucket === 'hoy') {
        return 'Tributos vencen hoy'
      }
      return `Tributos vencen el ${fmtDate(signal.dueDate)}`
    }
  }
}

/** ¿Esta señal pide atención inmediata? Pinta la tarjeta/fila en tono de alarma. */
export function isSignalUrgent(signal: AdminAlertSignal): boolean {
  if (signal.kind === 'tax_due') {
    return reminderBucket(signal.dueDate) !== 'proximo'
  }
  if (signal.kind === 'eta_due') {
    return reminderBucket(signal.eta) !== 'proximo'
  }
  return false
}

/** Columna "Viaje": dónde está el vehículo en la cadena, en una línea. */
export function tripSummary(row: AdminAlertRow): string {
  const parts: string[] = []

  if (row.shipment) {
    const status =
      SHIPMENT_STATUS_LABEL[row.shipment.status] ?? row.shipment.status
    parts.push(
      row.shipment.reference ? `${status} · ${row.shipment.reference}` : status,
    )
    if (row.shipment.arrivedAt) {
      parts.push(`arribó ${fmtDate(row.shipment.arrivedAt)}`)
    } else if (row.shipment.eta) {
      parts.push(`ETA ${fmtDate(row.shipment.eta)}`)
    }
  }

  if (row.customs) {
    parts.push(
      row.customs.duiNumber ? `DUI ${row.customs.duiNumber}` : 'En aduana',
    )
    if (row.customs.aforoChannel) {
      parts.push(
        AFORO_LABEL[row.customs.aforoChannel] ?? row.customs.aforoChannel,
      )
    }
    if (row.customs.taxDueDate) {
      parts.push(`tributos ${fmtDate(row.customs.taxDueDate)}`)
    }
  }

  return parts.length > 0 ? parts.join(' · ') : 'Sin embarque ni declaración'
}

/** Columna "Depende de": los motivos de bloqueo, ya deduplicados. */
export function blockedSummary(row: AdminAlertRow): string | null {
  const reasons = [...new Set(Object.values(row.blockedReasons))]
  return reasons.length > 0 ? reasons.join(' · ') : null
}

/**
 * El motivo de bloqueo con el que se agrupa "qué documento falta más". Un
 * vehículo puede tener más de una transición bloqueada (`blockedReasons` es un
 * mapa `toStateId -> motivo`); acá se cuenta una sola vez, por el primero que
 * calculó `getAdminOperations` (`Object.values` conserva el orden de
 * inserción), no por todos. No es una aproximación con pérdida de información
 * relevante: es la misma simplificación que ya hace `workBucket`, que tampoco
 * distingue entre transiciones bloqueadas de una fila.
 */
export function primaryBlockedReason(row: AdminAlertRow): string | null {
  return Object.values(row.blockedReasons)[0] ?? null
}

/**
 * Destino principal de un vehículo: su página de detalle, donde el
 * `StateChanger` de la cabecera ya muestra los motivos de bloqueo.
 *
 * Abre directamente la tab Logística (`?vtab=`): todo lo que enlaza acá nace
 * del circuito operativo —cola de trabajo, alertas, márgenes, notificaciones de
 * vehículo—, y aterrizar en Cotizaciones obligaba a un clic extra en cada caso.
 *
 * Es seguro dar por hecho que esa tab existe: `dashboard/page.tsx` manda a
 * `/leads` cualquier perspectiva que no sea admin/owner, que es exactamente la
 * condición con la que el detalle la renderiza. Importa porque `DetailTabs`
 * cae a la primera tab —no a su `defaultKey`— si el `?vtab=` no matchea.
 */
export function vehicleHref(vehicleId: string): string {
  return `/vehiculos/usa/${vehicleId}?vtab=logistica`
}

/** El tablero de operaciones filtrado a este vehículo (`FilterBar` busca por lote). */
export function boardHref(lot: string): string {
  return `/logistica?q=${encodeURIComponent(lot)}`
}

/** La página del embarque. Hasta G7 esto era un drawer detrás de `?open=`. */
export function shipmentHref(shipmentId: string): string {
  return `/logistica/embarques/${shipmentId}`
}

/** La página de la declaración. Hasta G11 esto era un drawer detrás de
 *  `?open=`; la ruta vieja sigue redirigiendo para los enlaces ya emitidos. */
export function customsHref(declarationId: string): string {
  return `/logistica/declaraciones/${declarationId}`
}

/**
 * Dónde lleva una notificación, según a qué apunta. `null` cuando no trae
 * referencia: se muestra sin CTA en vez de mandar a un destino inventado.
 */
export function notificationHref(n: AdminQueueNotification): string | null {
  if (n.refId == null) {
    return null
  }
  switch (n.refTable) {
    case 'vehicles':
      return vehicleHref(n.refId)
    case 'shipments':
      return shipmentHref(n.refId)
    case 'customs_declarations':
      return customsHref(n.refId)
    case 'leads':
      return `/leads?lead=${n.refId}`
    default:
      return null
  }
}
