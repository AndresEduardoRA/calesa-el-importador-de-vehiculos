import 'server-only'

import { createClient } from '@/lib/supabase/server'

/**
 * Permisos efectivos del usuario actual para el módulo de logística, resueltos
 * contra `has_permission()` en el servidor. Los componentes reciben estos
 * booleanos por props y nunca comparan `role` — cuando `has_permission()`
 * cambie sus tripas a roles dinámicos, este archivo es el único que hay que
 * tocar para que el frontend siga funcionando.
 */
export interface LogisticsPermissions {
  canWriteDocuments: boolean
  canWriteExpenses: boolean
  canWriteShipments: boolean
  canWriteCatalog: boolean
  canReadMargin: boolean
  canConfigStates: boolean
}

export async function getLogisticsPermissions(): Promise<LogisticsPermissions> {
  const supabase = await createClient()
  const [document, expense, shipment, catalog, margin, stateConfig] =
    await Promise.all([
      supabase.rpc('has_permission', { p_key: 'logistics.document.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.expense.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.shipment.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.catalog.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.margin.read' }),
      supabase.rpc('has_permission', {
        p_key: 'logistics.state_config.write',
      }),
    ])

  return {
    canWriteDocuments: document.data === true,
    canWriteExpenses: expense.data === true,
    canWriteShipments: shipment.data === true,
    canWriteCatalog: catalog.data === true,
    canReadMargin: margin.data === true,
    canConfigStates: stateConfig.data === true,
  }
}
