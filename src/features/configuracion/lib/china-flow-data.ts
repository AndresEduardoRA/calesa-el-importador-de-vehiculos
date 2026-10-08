import type {
  ChinaDocumentType,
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
 *  · Las columnas que sólo tienen sentido para vehículos USA (logística, vitrina, portal del
 *    cliente, `allowed_roles`) van con su valor neutro; ninguna sección que las muestre se
 *    renderiza en China (`FLOW_SUPPORT`). **`stale_after_days` pasa tal cual** (D1): es el umbral
 *    propio de la fase, y la sección «Alerta por demora» del inspector sólo existe con la regla de
 *    China encendida. **`counts_as_parts_arrival` pasa tal cual**
 *    (C6): es la fase de llegada de China, la que «Conexiones» deja elegir y la que mira
 *    «Llegó el vehículo» de los proyectos de repuestos vinculados a una unidad.
 *  · `allowed_roles` de una transición va `null`: «sin lista propia, manda la fase» (§6.3).
 *  · Un requisito de China trae las columnas de documento desde C5 (`document_type_id`, cantidad
 *    y formatos): se pasan tal cual. Las filas de dato y de espera las traen en su valor neutro.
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
    stale_after_days: c.stale_after_days,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: c.counts_as_parts_arrival,
    // H9: la marca de la fase se lee tal cual: el interruptor del inspector es el mismo en los tres flujos.
    allows_container_assignment: c.allows_container_assignment,
    // H8: la ventana de la declaración de aduana sólo existe en USA; el inspector no la muestra acá.
    allows_customs_declaration: false,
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
    document_type_id: r.document_type_id,
    field_key: r.field_key,
    wait_part_state_id: r.wait_part_state_id,
    min_files: r.min_files,
    max_files: r.max_files,
    allowed_mime_types: r.allowed_mime_types,
    is_blocking: r.is_blocking,
    notes: r.notes,
    created_by: r.created_by ?? '',
    created_at: r.created_at,
  }
}

/** Un tipo de documento de China con la forma de `document_types` (C5, decisión #6 de §14). */
export function chinaDocumentTypeAsDocumentType(
  d: ChinaDocumentType,
): DocumentType {
  return {
    id: d.id,
    name: d.name,
    description: d.description,
    is_active: d.is_active,
    sort_order: d.sort_order,
    created_at: d.created_at,
    created_by: d.created_by,
    updated_at: d.updated_at,
    updated_by: d.updated_by,
    // Sólo gobierna el portal del cliente de vehículos.
    is_client_visible_allowed: false,
    // H13: «Se usa como» sólo existe en el catálogo de USA.
    purpose_key: null,
    // Paso 5 de chapería: el vencimiento por tipo es sólo de USA.
    expiry_mode: null,
    default_validity_days: null,
    expiry_warn_days: null,
  }
}
