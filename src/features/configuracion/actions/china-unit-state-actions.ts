'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { denyUnlessCanConfigChinaStates } from '@/features/configuracion/queries/state-config-permissions'
import type { Json, UserRole } from '@/types/database'
import type { UpdateStatePatch } from '@/features/configuracion/components/flujos/flujos-screen'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from './state-requirement-actions'
import { num, s } from './form-helpers'

/**
 * Escrituras de la pestaña **China** de `/configuracion/flujos` (C1 de
 * docs/flujos-por-origen.md). Son las gemelas de `part-state-actions.ts` —**la misma firma,
 * argumento por argumento**, para que `FlujosScreen` reciba las de un flujo o las de otro sin
 * adaptar nada (§1.1)— y llaman a las once RPC `*_china_unit_state*` de C1.
 *
 * El candado de afuera es `flows.china.write` (`denyUnlessCanConfigChinaStates`); el de adentro
 * son las RPC, que reafirman la clave y se aplican igual si alguien las llama por PostgREST. Acá
 * no se replica ninguna regla.
 *
 * Qué NO hay, a propósito:
 *  · Roles por transición: las transiciones de China no tienen lista propia (§6.3).
 *  · Catálogo de tipos de documento: los documentos de las unidades China llegan con C5.
 *
 * Esperas a otro flujo (`add_china_unit_state_wait`): la RPC existe desde C1, algo las evalúa
 * desde C2 y desde C6 el otro flujo las ve (y Repuestos puede esperar a una fase de China), así
 * que la pantalla las ofrece: `addChinaUnitStateWait`, gemela de `addPartStateWait`.
 *
 * Todas revalidan `('/', 'layout')` además de su ruta, como las de los otros flujos.
 */

function revalidateFlujos() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

export interface ChinaStateActionResult {
  ok?: boolean
  error?: string
  /** El error es el conflicto de edición concurrente (PT409): ofrecer «Recargar». */
  conflict?: boolean
}

export async function createChinaUnitState(
  formData: FormData,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const color = s(formData.get('color'))
  const description = s(formData.get('description'))

  const { error } = await supabase.rpc('create_china_unit_state', {
    p_name: s(formData.get('name')) ?? '',
    // Spreads condicionales por `exactOptionalPropertyTypes`: omitir el
    // parámetro deja que Postgres aplique su DEFAULT.
    ...(color ? { p_color: color } : {}),
    ...(description ? { p_description: description } : {}),
    p_is_initial: formData.get('is_initial') === 'on',
    p_is_final: formData.get('is_final') === 'on',
    p_sort_order: num(formData.get('sort_order')),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Patch parcial como en vehículos (ausente = no tocar, `null` = limpiar un
 * anulable). El tipo es el de la pantalla porque **la firma es la misma**; los
 * campos que sólo existen en vehículos no los manda nunca la pantalla de
 * China (`FLOW_SUPPORT`), y si alguien los manda la RPC los rechaza
 * con 22023 y los nombra.
 */
export async function updateChinaUnitState(
  id: string,
  patch: UpdateStatePatch,
  expectedUpdatedAt?: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_china_unit_state', {
    p_id: id,
    p_patch: patch as Json,
    ...(expectedUpdatedAt !== undefined
      ? { p_expected_updated_at: expectedUpdatedAt }
      : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateFlujos()
  return { ok: true }
}

/** Una llamada, una transacción, una fila de auditoría — ver `reorderStates`. */
export async function reorderChinaUnitStates(
  orderedIds: string[],
  expectedUpdatedAt?: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('reorder_china_unit_states', {
    p_ids: orderedIds,
    ...(expectedUpdatedAt !== undefined
      ? { p_expected_updated_at: expectedUpdatedAt }
      : {}),
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function addChinaTransition(
  fromStateId: string,
  toStateId: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_china_unit_state_transition', {
    p_from_state_id: fromStateId,
    p_to_state_id: toStateId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removeChinaTransition(
  id: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_china_unit_state_transition', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Borrado real de una fase de China. **Cascadea** transiciones, requisitos y roles
 * concedidos, como `delete_part_state` (la de Repuestos): el diálogo de `FlujosScreen` cuenta lo que se va
 * antes de llamar acá (`stateCascade`) y la RPC lo deja contado en la auditoría. Sólo
 * rechaza la fase inicial (y, desde C2, una fase con unidades paradas en ella o en su
 * historial), con un mensaje legible (23514).
 */
export async function deleteChinaUnitState(
  id: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_china_unit_state', { p_id: id })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * La regla de roles de una FASE de China (§6.3): el conjunto completo de
 * roles que pueden mover una unidad hasta ella (`set_china_unit_state_allowed_roles`,
 * reemplazo completo, con dominancia sobre cada rol que se agrega o se quita).
 * Vacío = cualquiera con `china.unit.advance` (C2).
 *
 * Tiene la firma de `setStateRoleRule` por el contrato de `FlujosActions`, pero
 * China no tiene lista del enum: `rule.allowedRoles` no existe acá y, si
 * llegara, se rechaza en vez de ignorarlo en silencio. `expectedUpdatedAt`
 * tampoco aplica: la RPC reemplaza el conjunto y es idempotente.
 */
export async function setChinaUnitStateRoles(
  stateId: string,
  rule: { allowedRoles?: UserRole[]; roleIds: string[] },
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }
  if (rule.allowedRoles) {
    return {
      error:
        'El flujo China no tiene lista de roles del sistema: se concede por rol, sin excepciones.',
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_china_unit_state_allowed_roles', {
    p_state_id: stateId,
    p_role_ids: rule.roleIds,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

// ── Requisitos ───────────────────────────────────────────────────────────────

/** Mismo `AddRequirementInput` que vehículos; arranca en «solo avisa» (ver `addRequirement`). Hasta C2 la base rechaza todo dato (catálogo vacío) y hasta C5 todo documento, diciendo por qué. */
export async function addChinaRequirement(
  stateId: string,
  input: AddRequirementInput,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_china_unit_state_requirement', {
    p_state_id: stateId,
    p_kind: input.kind,
    p_is_blocking: input.isBlocking ?? false,
    p_min_files: input.minFiles ?? 1,
    ...(input.documentTypeId
      ? { p_document_type_id: input.documentTypeId }
      : {}),
    ...(input.fieldKey ? { p_field_key: input.fieldKey } : {}),
    ...(input.notes ? { p_notes: input.notes } : {}),
    ...(input.maxFiles != null ? { p_max_files: input.maxFiles } : {}),
    ...(input.allowedMimeTypes
      ? { p_allowed_mime_types: input.allowedMimeTypes }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Agrega a una fase de China una **espera** a una fase de Repuestos (C6): la unidad no entra
 * a ella hasta que todos sus repuestos en curso llegaron a esa fase. Gemela de
 * `addPartStateWait` y de `addVehicleStateWait`, con la misma firma; el gate es el del flujo
 * que espera, `flows.china.write`. Nace en «solo avisa»: bloquear es un paso aparte, a
 * propósito (`setChinaRequirementBlocking`). Los rechazos de la RPC (la fase no existe, ya la
 * espera, falta la clave) llegan tal cual, con su mensaje legible.
 */
export async function addChinaUnitStateWait(
  stateId: string,
  waitStateId: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_china_unit_state_wait', {
    p_state_id: stateId,
    p_wait_state_id: waitStateId,
    p_is_blocking: false,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function setChinaRequirementShape(
  requirementId: string,
  input: RequirementShapeInput,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc(
    'set_china_unit_state_requirement_shape',
    {
      p_id: requirementId,
      p_min_files: input.minFiles,
      ...(input.maxFiles != null ? { p_max_files: input.maxFiles } : {}),
      ...(input.allowedMimeTypes
        ? { p_allowed_mime_types: input.allowedMimeTypes }
        : {}),
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function setChinaRequirementBlocking(
  requirementId: string,
  isBlocking: boolean,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc(
    'set_china_unit_state_requirement_blocking',
    {
      p_id: requirementId,
      p_is_blocking: isBlocking,
    },
  )
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removeChinaRequirement(
  requirementId: string,
): Promise<ChinaStateActionResult> {
  const denied = await denyUnlessCanConfigChinaStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_china_unit_state_requirement', {
    p_id: requirementId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}
