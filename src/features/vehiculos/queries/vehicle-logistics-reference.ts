import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { flowFieldLabel } from '@/features/configuracion/lib/flow-fields'
import {
  getVehicleFieldFacts,
  getVehicleWaitFacts,
} from '@/features/logistica/queries/vehicle-field-facts'
import {
  approvedDocumentCounts,
  isDocumentRequirementCovered,
} from '@/features/logistica/lib/document-progress'
import { unmetWaitLabels } from '@/features/logistica/lib/vehicle-waits'
import {
  getVehicleBelongsTo,
  type VehicleBelongsTo,
} from '@/features/logistica/queries/vehicle-belongs-to'

export interface VehicleLogisticsReferenceData {
  /** false = RLS no dejó ver nada de este vehículo (no es "de este asesor"). */
  hasAccess: boolean
  /** Documentos con status = 'uploaded', esperando aprobar o rechazar. */
  pendingReviewCount: number
  /** Su embarque (el grupo de su referencia) y su declaración activa, si
   *  tiene: las filas «Embarque» y «Declaración» de la sección Logística. */
  belongsTo: VehicleBelongsTo
  /** stateId -> lo que falta para entrar (solo requisitos bloqueantes): documentos, datos y,
   *  desde E2, esperas a repuestos. */
  missingRequirementsByState: Record<string, string[]>
}

const EMPTY: VehicleLogisticsReferenceData = {
  hasAccess: false,
  pendingReviewCount: 0,
  belongsTo: { shipment: null, declaration: null },
  missingRequirementsByState: {},
}

/**
 * Lo mínimo de logística que la **ficha comercial** (`/vehiculos/{id}`) sigue
 * necesitando después de que el detalle logístico se mudó a
 * `/logistica/vehiculo/{id}`:
 *
 *  · `missingRequirementsByState` — alimenta los `blockedReasons` de
 *    `StateChanger`, que se queda en la ficha porque el cambio de estado no es
 *    solo logístico (también cubre los estados de venta). **Mismo cálculo y
 *    mismo shape** que en `getVehicleLogisticsData`: requisitos bloqueantes
 *    menos los tipos de documento ya aprobados.
 *  · el resto — alimenta la sección "Logística" de solo lectura de la ficha.
 *
 * Es un subconjunto estricto de `getVehicleLogisticsData`, que sigue existiendo
 * intacta para la página de detalle logístico. Lo que esta NO trae, y era el
 * grueso del costo: las filas completas de documentos y gastos, los tres
 * catálogos, y la generación de una signed URL por documento (un round-trip a
 * Storage por fila). De `vehicle_documents` solo se leen dos columnas.
 */
export async function getVehicleLogisticsReference(
  vehicleId: string,
): Promise<VehicleLogisticsReferenceData> {
  const supabase = await createClient()

  const { data: access } = await supabase.rpc('can_access_vehicle_logistics', {
    p_vehicle_id: vehicleId,
  })
  if (access !== true) {
    return EMPTY
  }

  const [
    { data: documents },
    { data: requirements },
    { data: fieldRequirements },
    fieldFactsByVehicle,
    waitFactsByVehicle,
    belongsTo,
  ] = await Promise.all([
    supabase
      .from('vehicle_documents')
      // `expires_on`: un vencido no cuenta (paso 4, `approvedDocumentCounts`).
      .select('status, document_type_id, expires_on')
      .eq('vehicle_id', vehicleId)
      .is('deleted_at', null),
    supabase
      .from('vehicle_state_requirements')
      .select(
        'state_id, document_type_id, min_files, max_files, document_type:document_types(name)',
      )
      .eq('is_blocking', true)
      .eq('kind', 'document'),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, field_key, threshold_pct')
      .eq('is_blocking', true)
      .eq('kind', 'field'),
    getVehicleFieldFacts(supabase, [vehicleId]),
    getVehicleWaitFacts(supabase, [vehicleId]),
    getVehicleBelongsTo(vehicleId),
  ])

  const docs = documents ?? []

  const approvedCounts = approvedDocumentCounts(docs)

  const missingRequirementsByState: Record<string, string[]> = {}
  for (const req of requirements ?? []) {
    // El filtro .eq('kind', 'document') ya lo garantiza; este != null solo
    // angosta el tipo (A5a, docs/repuestos-y-flujos.md §2.6).
    if (
      req.document_type_id == null ||
      isDocumentRequirementCovered(
        { minFiles: req.min_files, maxFiles: req.max_files },
        approvedCounts.get(req.document_type_id) ?? 0,
      )
    ) {
      continue
    }
    const docType = Array.isArray(req.document_type)
      ? req.document_type[0]
      : req.document_type
    const name = docType?.name ?? 'Documento'
    const list = missingRequirementsByState[req.state_id] ?? []
    list.push(name)
    missingRequirementsByState[req.state_id] = list
  }

  // A5b: un requisito de dato bloqueante no satisfecho frena igual que uno
  // documental (docs/repuestos-y-flujos.md §2.2).
  const isFieldSet = fieldFactsByVehicle.get(vehicleId)
  for (const req of fieldRequirements ?? []) {
    if (
      req.field_key == null ||
      (isFieldSet?.(req.field_key, req.threshold_pct) ?? false)
    ) {
      continue
    }
    const list = missingRequirementsByState[req.state_id] ?? []
    list.push(flowFieldLabel(req.field_key))
    missingRequirementsByState[req.state_id] = list
  }

  // E2: las esperas a repuestos bloqueantes sin cumplir, después de los datos (el orden del
  // mensaje de la base). Acá llega el `StateChanger` de la ficha USA: sin esto un destino con
  // una espera aparecería habilitado y la base lo rechazaría recién al confirmar.
  const waitFacts = waitFactsByVehicle.get(vehicleId)
  for (const stateId of new Set((waitFacts ?? []).map((w) => w.stateId))) {
    const labels = unmetWaitLabels(waitFacts, stateId)
    if (labels.length > 0) {
      missingRequirementsByState[stateId] = [
        ...(missingRequirementsByState[stateId] ?? []),
        ...labels,
      ]
    }
  }

  return {
    hasAccess: true,
    pendingReviewCount: docs.filter((d) => d.status === 'uploaded').length,
    belongsTo,
    missingRequirementsByState,
  }
}
