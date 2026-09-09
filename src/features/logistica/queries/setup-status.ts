import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getLogisticsNavBadges } from './nav-badges'

export interface LogisticsSetupStatus {
  hasPorts: boolean | null
  hasCarriers: boolean | null
  hasShipments: boolean | null
}

/**
 * Los tres pasos de la guía de arranque de la Bandeja del día: ¿hay puertos?,
 * ¿hay navieras/forwarders?, ¿hay algún embarque ya creado?
 *
 * `hasPorts` filtra por `is_available = true`, igual que
 * `getShipmentFormCatalogs()`: un puerto cargado pero deshabilitado no
 * destraba el select del form, así que tampoco cierra este paso.
 * `hasCarriers` no filtra nada, igual que `getLogisticsCatalogs()` —
 * `contact_companies` no distingue navieras de despachantes en la columna,
 * así que "hay alguna" es la misma pregunta que resuelve ese select.
 * `hasShipments` reusa el badge de la sidebar (`getLogisticsNavBadges()`,
 * `cache()`-wrapped y ya pedido por el layout de la sección en este mismo
 * request) en vez de contar de nuevo.
 *
 * `null`, no `false`, cuando una lectura falla — mismo criterio que
 * `nav-badges.ts`/`daily-inbox.ts`: el llamante decide qué hacer con la duda,
 * acá no se inventa un estado.
 */
export async function getLogisticsSetupStatus(): Promise<LogisticsSetupStatus> {
  const supabase = await createClient()

  const [ports, carriers, badges] = await Promise.all([
    supabase
      .from('ports')
      .select('id', { count: 'exact', head: true })
      .eq('is_available', true),
    supabase
      .from('contact_companies')
      .select('id', { count: 'exact', head: true }),
    getLogisticsNavBadges(),
  ])

  return {
    hasPorts: ports.error ? null : (ports.count ?? 0) > 0,
    hasCarriers: carriers.error ? null : (carriers.count ?? 0) > 0,
    hasShipments: badges.shipments == null ? null : badges.shipments > 0,
  }
}
