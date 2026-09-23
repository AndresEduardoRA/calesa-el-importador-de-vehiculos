import type {
  AdminAlertRow,
  AdminAlertSignal,
} from '@/features/dashboard/queries/admin-operations'
import type { AdminQueueNotification } from '@/features/dashboard/queries/admin-queue-notifications'
/** Texto de una señal, listo para UI. */
export function signalLabel(signal: AdminAlertSignal): string {
  switch (signal.kind) {
    case 'blocked':
      return signal.reasons.join(' · ')
    case 'stale':
      return `${signal.days} días en el estado (límite ${signal.threshold})`
  }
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
    case 'leads':
      return `/leads?lead=${n.refId}`
    default:
      return null
  }
}
