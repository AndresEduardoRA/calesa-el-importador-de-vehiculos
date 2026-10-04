import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type { AuditLog, LogAction } from '@/types/database'

/**
 * Las acciones que produce la pantalla de configuración de fases: las cinco que
 * G1 empezó a emitir, las cuatro que estrenó G2, `document_type_created`
 * (administración del catálogo de tipos de documento) y `state_order_updated`
 * (el arrastre, que deja UNA fila por gesto y no una por fase movida), y
 * `transition_updated` (A7: la regla de roles de una transición, que
 * `set_vehicle_transition_roles()` audita; los roles adicionales de una fase
 * salen como `state_updated` con `extra_roles`). Es la lista completa de lo que
 * puede aparecer en este historial, y filtrar por ella es lo que lo distingue
 * de `/actividad`, que muestra las 67.
 */
export const FLUJOS_ACTIONS = [
  'state_created',
  'state_updated',
  'state_order_updated',
  'state_deleted',
  'transition_created',
  'transition_updated',
  'transition_deleted',
  'state_requirement_created',
  'state_requirement_updated',
  'state_requirement_deleted',
  'document_type_created',
  'document_type_updated',
  'document_type_deleted',
] as const satisfies readonly LogAction[]

/**
 * Las tablas que cada flujo audita, por `audit_logs.target_table`. **Las RPC de
 * repuestos y de China reutilizan los verbos de las de vehículos** (`state_created`,
 * `transition_deleted`…) y se distinguen sólo por esta columna (B2a,
 * docs/DECISIONES.md): sin acotar por ella, el historial de vehículos mostraría
 * las fases de repuestos y al revés. `document_types` es el catálogo de tipos de
 * documento de vehículos; el de repuestos audita con `parts_catalog_*`, que no
 * está en `FLUJOS_ACTIONS`.
 */
export const FLUJOS_AUDIT_TABLES = {
  usa: [
    'vehicle_states',
    'vehicle_state_transitions',
    'vehicle_state_requirements',
    'document_types',
  ],
  china: [
    'china_unit_states',
    'china_unit_state_transitions',
    'china_unit_state_requirements',
  ],
  parts: ['part_states', 'part_state_transitions', 'part_state_requirements'],
} as const satisfies Record<FlowKind, readonly string[]>

export type FlujosAuditRow = AuditLog & {
  actor: { full_name: string } | null
}

/**
 * Historial de cambios de configuración del flujo (§B.9, tercera vista), de UN
 * flujo: `flow` acota por `target_table` (ver `FLUJOS_AUDIT_TABLES`).
 *
 * **No relee la fila para "traducirla"**: el jsonb de cada acción ya trae los
 * nombres además de los uuids —lo hacen a propósito las RPC de G1 y G2— así
 * que una fila de transición se lee «Grúa a patio USA → Arribado a puerto
 * Chile» sin ningún join contra `vehicle_states`, y sigue leyéndose igual
 * después de que la fase se renombre o se borre. Ese es el punto de guardar el
 * nombre en el evento y no resolverlo al mostrarlo.
 *
 * `audit_logs` es sólo-lectura para `authenticated` y su RLS ya la acota a
 * owner (y a admin salvo filas de un owner), así que acá no hay gate propio:
 * un admin ve el historial que le corresponde y nada más.
 */
export async function getFlujosAudit(
  flow: FlowKind = 'usa',
  limit = 40,
): Promise<FlujosAuditRow[]> {
  const supabase = await createClient()

  const { data } = await supabase
    .from('audit_logs')
    .select('*, actor:profiles!actor_id(full_name)')
    .in('action', FLUJOS_ACTIONS)
    .in('target_table', [...FLUJOS_AUDIT_TABLES[flow]])
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(limit)

  return (data ?? []) as FlujosAuditRow[]
}
