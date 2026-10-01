import 'server-only'

import { getEffectivePermissions } from '@/features/auth/lib/permissions'
import type { LogisticsPermissions } from '../types'

/**
 * Permisos efectivos del usuario actual para el módulo de logística.
 * Los componentes reciben estos booleanos por props y nunca comparan `role`.
 *
 * Desde la Fase 3 del RBAC esto es **una proyección**, no un cálculo: la
 * decisión entera —qué permisos tengo, intersectados con la perspectiva
 * activa— la toma `getEffectivePermissions()` en una sola llamada a SQL. Acá
 * solo se traducen las claves a los nombres de campo que ya consumen los
 * componentes.
 *
 * **Qué desapareció y por qué importa.** Antes este archivo tenía `ROLE_GATE`:
 * una copia en TypeScript del `CASE` de `has_permission()`, mantenida a mano,
 * que existía solo para poder intersectar con la perspectiva —un concepto que
 * SQL no tenía—. Eran dos fuentes de verdad para la misma regla, tanto que el
 * baseline del smoke trae una sección (`role_gate_drift`) dedicada a detectar
 * cuándo se desincronizaban. Ahora la intersección se calcula en SQL
 * (`my_effective_permissions()`), así que la copia no tiene razón de existir:
 * agregar una clave o cambiarle el rol es una migración y nada más.
 *
 * De paso, el costo pasa de **7 RPC en paralelo por render** a una sola llamada
 * cacheada por request.
 *
 * ⚠ Sigue siendo simulación de UI, no un límite de seguridad: RLS evalúa el rol
 * real. Ver `getEffectivePermissions()` y §6.4 del diseño.
 */
export async function getLogisticsPermissions(): Promise<LogisticsPermissions> {
  const can = await getEffectivePermissions()

  return {
    canWriteDocuments: can.has('logistics.document.write'),
    canWriteExpenses: can.has('logistics.expense.write'),
    canWriteShipments: can.has('logistics.shipment.write'),
    canWriteCustoms: can.has('logistics.customs.write'),
    canWriteCatalog: can.has('logistics.catalog.write'),
    canReadMargin: can.has('logistics.margin.read'),
    canConfigStates: can.has('logistics.state_config.write'),
    canWriteTransport: can.has('logistics.transport.write'),
  }
}
