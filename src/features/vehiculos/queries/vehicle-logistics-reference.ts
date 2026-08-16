import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getVehicleActiveShipment } from '@/features/logistica/queries/shipments'
import { getVehicleActiveCustomsDeclaration } from '@/features/logistica/queries/customs'

export interface VehicleLogisticsReferenceData {
  /** false = RLS no dejó ver nada de este vehículo (no es "de este asesor"). */
  hasAccess: boolean
  /** Documentos con status = 'uploaded', esperando aprobar o rechazar. */
  pendingReviewCount: number
  /** Embarque activo al que consolida este vehículo, si hay. */
  activeShipment: { id: string; reference: string | null } | null
  /** Declaración aduanera activa que ampara este vehículo, si hay. */
  activeCustomsDeclaration: { id: string; duiNumber: string | null } | null
  /** stateId -> nombres de document_type que faltan (solo requisitos bloqueantes). */
  missingRequirementsByState: Record<string, string[]>
}

const EMPTY: VehicleLogisticsReferenceData = {
  hasAccess: false,
  pendingReviewCount: 0,
  activeShipment: null,
  activeCustomsDeclaration: null,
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
    activeShipment,
    activeCustomsDeclaration,
  ] = await Promise.all([
    supabase
      .from('vehicle_documents')
      .select('status, document_type_id')
      .eq('vehicle_id', vehicleId)
      .is('deleted_at', null),
    supabase
      .from('vehicle_state_requirements')
      .select('state_id, document_type_id, document_type:document_types(name)')
      .eq('is_blocking', true),
    getVehicleActiveShipment(vehicleId),
    getVehicleActiveCustomsDeclaration(vehicleId),
  ])

  const docs = documents ?? []

  const approvedTypeIds = new Set(
    docs.filter((d) => d.status === 'approved').map((d) => d.document_type_id),
  )

  const missingRequirementsByState: Record<string, string[]> = {}
  for (const req of requirements ?? []) {
    if (approvedTypeIds.has(req.document_type_id)) {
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

  return {
    hasAccess: true,
    pendingReviewCount: docs.filter((d) => d.status === 'uploaded').length,
    activeShipment,
    activeCustomsDeclaration,
    missingRequirementsByState,
  }
}
