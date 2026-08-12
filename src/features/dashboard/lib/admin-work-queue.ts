import type { AdminAlertRow } from '@/features/dashboard/queries/admin-operations'
import type { AdminQueueNotification } from '@/features/dashboard/queries/admin-queue-notifications'

export type WorkBucket = 'cola' | 'tercero'

export interface AdminWorkQueue {
  /** Bloqueados con algo que revisar de nuestro lado. */
  cola: AdminAlertRow[]
  /** Bloqueados sin nada que revisar acá → se asume tercero. */
  tercero: AdminAlertRow[]
  /** Todas las filas con señal: la tabla de detalle. */
  alerts: AdminAlertRow[]
  /** Notificaciones que NO se colapsaron en una fila de vehículo. */
  notifications: AdminQueueNotification[]
  /** vehicleId -> nº de notificaciones no leídas colapsadas en esa fila. */
  notifCountByVehicle: Record<string, number>
}

/**
 * A qué bloque accionable pertenece una fila, o `null` si no pertenece a
 * ninguno. Ver la regla completa en `buildAdminWorkQueue`.
 */
export function workBucket(row: AdminAlertRow): WorkBucket | null {
  if (Object.keys(row.blockedReasons).length === 0) {
    return null
  }
  return row.pendingDocsCount > 0 ? 'cola' : 'tercero'
}

/**
 * **Regla de deduplicación del inicio de admin.**
 *
 * Cola de trabajo, "esperando a un tercero" y la tabla de alertas comparten
 * `blockedReasons` como fuente. Sin una regla explícita el mismo vehículo
 * aparecería tres veces sin que se entienda por qué. La regla es:
 *
 * 1. **Una fuente, una fila por vehículo.** `getAdminOperations()` devuelve un
 *    array sin `vehicleId` repetido. Los tres bloques son *vistas* de ese
 *    array, no consultas independientes.
 *
 * 2. **Partición mutuamente excluyente** de las filas bloqueadas
 *    (`workBucket`), de modo que ningún vehículo sea tarjeta en los dos
 *    bloques a la vez:
 *    · `pendingDocsCount > 0` → `cola`. Hay documentos en `uploaded` esperando
 *      revisión: la pelota está de nuestro lado. Esto **no** es una
 *      aproximación, es verificable.
 *    · `pendingDocsCount === 0` → `tercero`. Falta un documento que nadie
 *      subió todavía.
 *      ⚠ **Es un proxy, no una verdad.** `blockedReasons` no sabe si el
 *      bloqueo es externo: `computeTransitionBlock` solo responde "falta este
 *      documento aprobado". Acá se asume externo cuando no hay nada que
 *      revisar de nuestro lado — que es lo más cerca que se puede estar sin
 *      un campo que distinga responsable interno de externo. Decisión tomada
 *      a conciencia; si algún día `vehicle_state_requirements` gana ese campo,
 *      este `else` es el único lugar a cambiar.
 *    · Sin `blockedReasons` → ninguno de los dos. Sus señales (antigüedad,
 *      ETA, tributos) se ven solo en la tabla.
 *
 * 3. **La tabla de alertas no es un tercer conjunto de vehículos**, es el
 *    detalle de *todas* las filas con señal. Que un vehículo bloqueado salga
 *    arriba como tarjeta y abajo como fila es deliberado y jerárquico: arriba
 *    *qué hacer*, abajo *el estado completo*. La columna "Depende de" marca el
 *    bucket para que se lea como el mismo objeto, no como uno nuevo.
 *
 * 4. **Notificaciones: se colapsan contra las filas.** Una notificación con
 *    `ref_table = 'vehicles'` cuyo `ref_id` ya está en `rows` no se lista como
 *    ítem propio — suma a `notifCountByVehicle` y se muestra como badge en la
 *    tarjeta/fila de ese vehículo. Solo las que no matchean (o apuntan a
 *    embarques, declaraciones o leads) sobreviven como ítems propios.
 */
export function buildAdminWorkQueue(
  rows: AdminAlertRow[],
  notifications: AdminQueueNotification[],
): AdminWorkQueue {
  const cola: AdminAlertRow[] = []
  const tercero: AdminAlertRow[] = []

  for (const row of rows) {
    const bucket = workBucket(row)
    if (bucket === 'cola') {
      cola.push(row)
    } else if (bucket === 'tercero') {
      tercero.push(row)
    }
  }

  const rowIds = new Set(rows.map((r) => r.vehicleId))
  const notifCountByVehicle: Record<string, number> = {}
  const orphans: AdminQueueNotification[] = []

  for (const n of notifications) {
    if (n.refTable === 'vehicles' && n.refId != null && rowIds.has(n.refId)) {
      notifCountByVehicle[n.refId] = (notifCountByVehicle[n.refId] ?? 0) + 1
    } else {
      orphans.push(n)
    }
  }

  return {
    cola,
    tercero,
    alerts: rows,
    notifications: orphans,
    notifCountByVehicle,
  }
}
