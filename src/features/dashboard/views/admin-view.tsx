import type { Profile } from '@/types/database'
import { OperationsPanel } from '../components/operations-panel'
import { buildAdminWorkQueue } from '../lib/admin-work-queue'
import { getAdminOperations } from '../queries/admin-operations'
import { getAdminQueueNotifications } from '../queries/admin-queue-notifications'

/**
 * Perspectiva ADMIN: la cola de trabajo, "esperando a un tercero" y la tabla de
 * alertas. El tipo de cambio, que era el elemento principal, se mudó al topbar
 * (`ExchangeRateWidget`): se consulta desde cualquier pantalla, así que dejó de
 * tener sentido como tarjeta de una sola página.
 *
 * Los tres bloques salen de **una sola** lectura de vehículos
 * (`getAdminOperations`) más las notificaciones operativas sin leer; la
 * partición entre ellos y el colapso de notificaciones los decide
 * `buildAdminWorkQueue`, que es donde está documentada la regla de
 * deduplicación.
 *
 * El panel entra entero en el viewport: el contenedor fija su alto y las dos
 * filas se lo reparten, así que lo que sobra scrollea dentro de cada sección y
 * no empuja la página. En móvil el alto vuelve a ser natural — apilado, un alto
 * fijo por bloque solo escondería contenido.
 *
 * `OperationsPanel` lo comparte con el inicio de owner, que muestra lo mismo
 * más sus márgenes y su plata comprometida.
 */
export async function AdminDashboard({ profile }: { profile: Profile }) {
  const [operations, queueNotifications] = await Promise.all([
    getAdminOperations(),
    getAdminQueueNotifications(profile.id),
  ])

  const queue = buildAdminWorkQueue(
    operations.rows,
    queueNotifications.notifications,
  )

  return (
    // 10rem = topbar (4) + padding del main (3) + padding del card (3).
    <div className="grid gap-6 lg:h-[calc(100dvh-10rem)] lg:grid-cols-3 lg:grid-rows-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <OperationsPanel
        operations={operations}
        queue={queue}
        notificationsTotal={queueNotifications.total}
      />
    </div>
  )
}
