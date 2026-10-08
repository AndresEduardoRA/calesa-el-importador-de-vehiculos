'use server'

import { createClient } from '@/lib/supabase/server'
import {
  denyUnlessCanConfigChinaStates,
  denyUnlessCanConfigPartStates,
  denyUnlessCanConfigStates,
} from '@/features/configuracion/queries/state-config-permissions'
import type { FlowKind } from '@/features/configuracion/lib/flow-model'
import type {
  RequirementCandidate,
  RequirementImpact,
} from '@/features/configuracion/lib/phase-out-of-rule'

/**
 * El «¿cuántos quedarían fuera de regla?» del inspector de `/configuracion/flujos` (H3,
 * docs/auditoria-coherencia.md): de las entidades de la fase que quien mira puede ver, cuántas NO
 * cumplirían este requisito si la fase lo pidiera de forma bloqueante. Una pregunta de sólo lectura,
 * para un requisito que ya existe (que se va a volver bloqueante o a cambiar de forma) o para uno que
 * todavía no (el que se está por agregar).
 *
 * Lo calcula la base (`vehicle_requirement_impact`, `china_unit_requirement_impact` y
 * `part_item_requirement_impact`) con el MISMO evaluador que la RPC de cambio de fase, y sólo cuenta
 * lo que la persona ve: acá no se evalúa ni se filtra nada. El candado de afuera es el de configurar
 * las fases del flujo —es una pregunta de quien está por escribir—; el de adentro es el gate de cada
 * RPC.
 */
export type RequirementImpactResult =
  { impact: RequirementImpact } | { error: string }

export async function previewRequirementImpact(
  flow: FlowKind,
  stateId: string,
  candidate: RequirementCandidate,
): Promise<RequirementImpactResult> {
  const denied =
    flow === 'usa'
      ? await denyUnlessCanConfigStates()
      : flow === 'china'
        ? await denyUnlessCanConfigChinaStates()
        : flow === 'parts'
          ? await denyUnlessCanConfigPartStates()
          : 'Flujo desconocido.'
  if (denied) {
    return { error: denied }
  }

  // Las claves que se omiten caen en el DEFAULT de la RPC (`exactOptionalPropertyTypes`: sin `undefined`).
  const shared = {
    p_state_id: stateId,
    p_kind: candidate.kind,
    ...(candidate.kind === 'field'
      ? {
          p_field_key: candidate.fieldKey,
          // El umbral de un dato existe sólo en USA (vehicle_requirement_impact).
          ...(flow === 'usa' && candidate.thresholdPct != null
            ? { p_threshold_pct: candidate.thresholdPct }
            : {}),
        }
      : {
          p_document_type_id: candidate.documentTypeId,
          p_min_files: candidate.minFiles,
          ...(candidate.maxFiles != null
            ? { p_max_files: candidate.maxFiles }
            : {}),
          ...(candidate.allowedMimeTypes
            ? { p_allowed_mime_types: candidate.allowedMimeTypes }
            : {}),
        }),
  }

  const supabase = await createClient()
  const { data, error } =
    flow === 'usa'
      ? await supabase.rpc('vehicle_requirement_impact', shared)
      : flow === 'china'
        ? await supabase.rpc('china_unit_requirement_impact', shared)
        : await supabase.rpc('part_item_requirement_impact', shared)
  if (error) {
    return { error: error.message }
  }
  const row = data?.[0]
  if (!row) {
    return { error: 'No se pudo calcular cuántos quedarían fuera de regla.' }
  }
  return { impact: { checked: Number(row.checked), unmet: Number(row.unmet) } }
}
