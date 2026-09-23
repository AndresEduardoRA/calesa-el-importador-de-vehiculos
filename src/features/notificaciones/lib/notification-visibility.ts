import type { NotificationRow, NotificationType } from '@/types/database'

/**
 * Las agrupaciones logísticas se conservan como rutas directas de
 * mantenimiento, pero sus avisos no se proyectan en la UI general.
 */
export const HIDDEN_NOTIFICATION_TYPES = [
  'shipment_eta_due',
  'customs_tax_due',
] as const satisfies readonly NotificationType[]

export const HIDDEN_NOTIFICATION_REF_TABLES = [
  'shipments',
  'customs_declarations',
] as const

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
