import type { NotificationRow, NotificationType } from '@/types/database'

/**
 * Lo que sigue sin mostrarse es LEGADO: el aviso de llegada estimada de
 * embarque (`shipment_eta_due`) se retiró el 2026-10-05 —se borró su función y
 * su cron—, pero Postgres no quita un valor de un enum y las notificaciones
 * viejas de ese tipo siguen en la tabla. Las filas que apuntan a `shipments`
 * (la entidad congelada) tampoco: lo único que las producía era ese aviso.
 *
 * El aviso de plazo de tributos (`customs_tax_due`, que apunta a
 * `customs_declarations`) vuelve a verse con la revocación de la política del
 * 2026-09-23 (`docs/DECISIONES.md`, 2026-10-05).
 */
export const HIDDEN_NOTIFICATION_TYPES = [
  'shipment_eta_due',
] as const satisfies readonly NotificationType[]

export const HIDDEN_NOTIFICATION_REF_TABLES = ['shipments'] as const

const HIDDEN_REF_TABLES = new Set<string>(HIDDEN_NOTIFICATION_REF_TABLES)

export function isNotificationVisible(notification: {
  type: NotificationRow['type'] | string
  ref_table: NotificationRow['ref_table']
}): boolean {
  return (
    !HIDDEN_NOTIFICATION_TYPES.some((type) => type === notification.type) &&
    !HIDDEN_REF_TABLES.has(notification.ref_table ?? '')
  )
}
