import type {
  DocumentType,
  PartDocumentType,
  PartState,
  PartStateRequirement,
  PartStateTransition,
  VehicleState,
  VehicleStateTransition,
} from '@/types/database'
import type { FlowRequirementRow } from './flow-model'

/**
 * Las filas del flujo de repuestos con la forma de las de vehículos (B2b,
 * docs/repuestos-y-flujos.md §1.1: «un motor, dos catálogos de fases»).
 *
 * `buildFlowModel`, el camino, la lista y el inspector consumen `VehicleState`,
 * `VehicleStateTransition` y compañía. En vez de duplicar esas pantallas, las
 * filas de repuestos se **adaptan** acá, una sola vez y en un solo lugar:
 *
 *  · Las columnas que sólo tienen sentido para vehículos (logística, demora,
 *    vitrina, portal del cliente, `allowed_roles`) van con su valor neutro.
 *    **Ninguna sección que las muestre se renderiza en repuestos**
 *    (`FLOW_CAPABILITIES`): el valor neutro nunca se ve ni se escribe.
 *  · `allowed_roles` de una transición va `null`: es «sin lista propia, manda
 *    la fase», que es literalmente lo que son las transiciones de repuestos
 *    (§4.3). Así `FlowStateVM.incoming` dice lo correcto sin código aparte.
 *  · Los requisitos tienen exactamente las mismas columnas en los dos flujos
 *    (A5a, B2a): sólo se reetiqueda el tipo.
 *
 * Puro: sin I/O ni React.
 */

export function partStateAsFlowState(p: PartState): VehicleState {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    color: p.color,
    icon: p.icon,
    is_initial: p.is_initial,
    is_final: p.is_final,
    is_active: p.is_active,
    sort_order: p.sort_order,
    created_at: p.created_at,
    // `vehicle_states.created_by` es NOT NULL; en repuestos es anulable
    // (ON DELETE SET NULL). Nada de esta pantalla lo lee.
    created_by: p.created_by ?? '',
    updated_at: p.updated_at,
    updated_by: p.updated_by,
    allowed_roles: [],
    is_logistics_phase: false,
    stale_after_days: null,
    is_public_listing: false,
    is_client_visible: false,
    client_label: null,
    client_description: null,
    counts_as_parts_arrival: false,
    // H9: la marca de la fase se lee tal cual: el interruptor del inspector es el mismo en los tres flujos.
    allows_container_assignment: p.allows_container_assignment,
    // H8: la ventana de la declaración de aduana sólo existe en USA; el inspector no la muestra acá.
    allows_customs_declaration: false,
  }
}

export function partTransitionAsFlowTransition(
  t: PartStateTransition,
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

export function partRequirementAsFlowRequirement(
  r: PartStateRequirement,
): FlowRequirementRow {
  // `wait_part_state_id` es la columna de las esperas de USA hacia Repuestos; las
  // de Repuestos hacia USA viajan en `wait_vehicle_state_id` (que el spread deja
  // pasar y `FlowRequirementRow` declara). `buildFlowModel` las lee de las dos.
  return { ...r, wait_part_state_id: null }
}

/** Un tipo de documento de repuestos con la forma de `document_types`. */
export function partDocumentTypeAsDocumentType(
  d: PartDocumentType,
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
