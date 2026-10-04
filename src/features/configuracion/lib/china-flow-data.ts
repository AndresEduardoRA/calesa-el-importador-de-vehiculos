import type {
  ChinaUnitState,
  ChinaUnitStateRequirement,
  ChinaUnitStateTransition,
  DocumentType,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import type { FlowRequirementRow } from './flow-model'

/**
 * Las filas del flujo China con la forma de las de vehículos (C1,
 * docs/flujos-por-origen.md §1.1: «un motor, tres catálogos de fases»). Gemelo de
 * `part-flow-data.ts`: `buildFlowModel`, el camino, la lista y el inspector consumen
 * `VehicleState` y compañía, y las filas de China se **adaptan** acá, una sola vez.
 *
 *  · Las columnas que sólo tienen sentido para vehículos USA (logística, demora, vitrina,
 *    portal del cliente, `allowed_roles`) van con su valor neutro; ninguna sección que las
 *    muestre se renderiza en China (`FLOW_SUPPORT`). `counts_as_parts_arrival` (C6) y
 *    `stale_after_days` (D1) llegarán como columnas de `china_unit_states` y se leerán acá.
 *  · `allowed_roles` de una transición va `null`: «sin lista propia, manda la fase» (§6.3).
 *  · Un requisito de China no tiene columnas de documento (llegan con C5): se completan
 *    con su valor neutro y ninguna fila las usa (`kind` es `field` o `wait`).
 *
 * Puro: sin I/O ni React.
 */

export function chinaStateAsFlowState(c: ChinaUnitState): VehicleState {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    color: c.color,
    icon: c.icon,
    is_initial: c.is_initial,
    is_final: c.is_final,
    is_active: c.is_active,
    sort_order: c.sort_order,
    created_at: c.created_at,
    // `vehicle_states.created_by` es NOT NULL; en China es anulable (ON DELETE SET NULL).
    created_by: c.created_by ?? '',
    updated_at: c.updated_at,
    updated_by: c.updated_by,
    allowed_roles: [],
    is_logistics_phase: false,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
  }
}

export function chinaTransitionAsFlowTransition(
  t: ChinaUnitStateTransition,
): VehicleStateTransition {
  return {
    id: t.id,
    from_state_id: t.from_state_id,
    to_state_id: t.to_state_id,
    created_at: t.created_at,
    created_by: t.created_by ?? '',
    allowed_roles: null,
  }
}

export function chinaRequirementAsFlowRequirement(
  r: ChinaUnitStateRequirement,
): FlowRequirementRow {
  return {
    id: r.id,
    state_id: r.state_id,
    kind: r.kind,
    document_type_id: null,
    field_key: r.field_key,
    wait_part_state_id: r.wait_part_state_id,
    min_files: 1,
    max_files: null,
    allowed_mime_types: null,
    is_blocking: r.is_blocking,
    notes: r.notes,
    created_by: r.created_by ?? '',
    created_at: r.created_at,
  }
}

/** China todavía no tiene tipos de documento (C5): el catálogo que el motor recibe va vacío. */
export const NO_CHINA_DOCUMENT_TYPES: DocumentType[] = []
