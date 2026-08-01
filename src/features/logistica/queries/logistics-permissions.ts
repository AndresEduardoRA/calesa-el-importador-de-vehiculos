import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getPerspective } from '@/lib/layout/perspective'
import type { UserRole } from '@/types/database'
import type { LogisticsPermissions } from '../types'

/**
 * Espeja el CASE de `has_permission()` en SQL
 * (20260731090001_logistics_permission_facade.sql) para poder aplicarle la
 * restricción de perspectiva más abajo, donde SQL no tiene ese concepto.
 * Es la única duplicación de esa fuente de verdad en el proyecto: si el CASE
 * cambia (nueva clave, rol distinto), este mapa hay que actualizarlo a mano.
 */
const ROLE_GATE: Record<keyof LogisticsPermissions, UserRole[]> = {
  canWriteDocuments: ['admin', 'owner'],
  canWriteExpenses: ['admin', 'owner'],
  canWriteShipments: ['admin', 'owner'],
  canWriteCustoms: ['admin', 'owner'],
  canWriteCatalog: ['admin', 'owner'],
  canReadMargin: ['admin', 'owner'],
  canConfigStates: ['owner'],
}

/**
 * Permisos efectivos del usuario actual para el módulo de logística.
 * Los componentes reciben estos booleanos por props y nunca comparan
 * `role` — cuando `has_permission()` cambie sus tripas a roles dinámicos,
 * este archivo es el único que hay que tocar para que el frontend siga
 * funcionando.
 *
 * `permisos_efectivos = permisos(rol_real) ∩ permisos(perspectiva_activa)`:
 * la perspectiva simulada (`getPerspective()`) solo puede RESTRINGIR, nunca
 * ampliar. Antes de esta función, un owner en perspectiva "asesor" veía las
 * secciones viejas de la app restringidas pero los controles de logística
 * seguían habilitados, porque `has_permission()` resuelve siempre contra el
 * rol REAL (RLS no tiene concepto de perspectiva). Importante: esto sigue
 * siendo una simulación de UI, no un límite de seguridad — RLS evalúa el rol
 * real, así que un owner en perspectiva "asesor" igual podría escribir
 * llamando el RPC directo. Es aceptable y deliberado (la perspectiva existe
 * para ver lo que ve otro rol), pero no hay que asumir que restringe nada
 * más allá de esta UI.
 */
export async function getLogisticsPermissions(): Promise<LogisticsPermissions> {
  const supabase = await createClient()
  const [document, expense, shipment, customs, catalog, margin, stateConfig] =
    await Promise.all([
      supabase.rpc('has_permission', { p_key: 'logistics.document.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.expense.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.shipment.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.customs.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.catalog.write' }),
      supabase.rpc('has_permission', { p_key: 'logistics.margin.read' }),
      supabase.rpc('has_permission', {
        p_key: 'logistics.state_config.write',
      }),
    ])

  const real: LogisticsPermissions = {
    canWriteDocuments: document.data === true,
    canWriteExpenses: expense.data === true,
    canWriteShipments: shipment.data === true,
    canWriteCustoms: customs.data === true,
    canWriteCatalog: catalog.data === true,
    canReadMargin: margin.data === true,
    canConfigStates: stateConfig.data === true,
  }

  const { role: perspectiveRole } = await getPerspective()

  const effective = {} as LogisticsPermissions
  for (const key of Object.keys(ROLE_GATE) as (keyof LogisticsPermissions)[]) {
    effective[key] = real[key] && ROLE_GATE[key].includes(perspectiveRole)
  }
  return effective
}
