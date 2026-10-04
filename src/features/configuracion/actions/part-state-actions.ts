'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { denyUnlessCanConfigPartStates } from '@/features/configuracion/queries/state-config-permissions'
import type { Json, UserRole } from '@/types/database'
import type { UpdateStatePatch } from '@/features/configuracion/components/flujos/flujos-screen'
import type {
  AddRequirementInput,
  RequirementShapeInput,
} from './state-requirement-actions'
import { num, s } from './form-helpers'

/**
 * Escrituras de la pestaña **Repuestos** de `/configuracion/flujos` (B2b de
 * docs/repuestos-y-flujos.md). Son las gemelas de `vehicle-state-actions.ts` y
 * `state-requirement-actions.ts` —**la misma firma, argumento por argumento**,
 * para que `FlujosScreen` reciba las de un flujo o las del otro sin adaptar
 * nada (§1.1)— y llaman a las once RPC `*_part_state*` de B2a.
 *
 * El candado de afuera es `flows.parts.write` (`denyUnlessCanConfigPartStates`);
 * el de adentro son las RPC, que reafirman la clave y se aplican igual si
 * alguien las llama por PostgREST. Acá no se replica ninguna regla.
 *
 * Qué NO hay, a propósito (§4.3, §2.3):
 *  · Roles por transición: las transiciones de repuestos no tienen lista propia.
 *  · Catálogo de tipos de documento: vive en `/repuestos/catalogos`, con
 *    `parts.catalog.write` (otra clave).
 *
 * Todas revalidan `('/', 'layout')` además de su ruta, como las de vehículos:
 * las fases de repuestos las leerán la tabla de ítems, el drawer y los filtros
 * (B3 y B4), repartidos entre grupos de ruta.
 */

function revalidateFlujos() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

export interface PartStateActionResult {
  ok?: boolean
  error?: string
  /** El error es el conflicto de edición concurrente (PT409): ofrecer «Recargar». */
  conflict?: boolean
}

export async function createPartState(
  formData: FormData,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const color = s(formData.get('color'))
  const description = s(formData.get('description'))

  const { error } = await supabase.rpc('create_part_state', {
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
 * repuestos (`FLOW_CAPABILITIES`), y si alguien los manda la RPC los rechaza
 * con 22023 y los nombra.
 */
export async function updatePartState(
  id: string,
  patch: UpdateStatePatch,
  expectedUpdatedAt?: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('update_part_state', {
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
export async function reorderPartStates(
  orderedIds: string[],
  expectedUpdatedAt?: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('reorder_part_states', {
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

export async function addPartTransition(
  fromStateId: string,
  toStateId: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_part_state_transition', {
    p_from_state_id: fromStateId,
    p_to_state_id: toStateId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removePartTransition(
  id: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_part_state_transition', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Borrado real de una fase de repuestos. Desde 20261002150000 **cascadea**
 * transiciones, requisitos y roles concedidos, como `delete_vehicle_state`: el
 * diálogo de `FlujosScreen` cuenta lo que se va antes de llamar acá
 * (`stateCascade`) y la RPC lo deja contado en la auditoría. Sólo rechaza la
 * fase inicial y (desde B3a) una fase con repuestos parados en ella o en su
 * historial, con un mensaje legible (23514).
 */
export async function deletePartState(
  id: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_part_state', { p_id: id })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * La regla de roles de una FASE de repuestos (§4.3): el conjunto completo de
 * roles que pueden mover un ítem hasta ella (`set_part_state_allowed_roles`,
 * reemplazo completo, con dominancia sobre cada rol que se agrega o se quita).
 * Vacío = cualquiera con `parts.item.advance`.
 *
 * Tiene la firma de `setStateRoleRule` por el contrato de `FlujosActions`, pero
 * repuestos no tiene lista del enum: `rule.allowedRoles` no existe acá y, si
 * llegara, se rechaza en vez de ignorarlo en silencio. `expectedUpdatedAt`
 * tampoco aplica: la RPC reemplaza el conjunto y es idempotente.
 */
export async function setPartStateRoles(
  stateId: string,
  rule: { allowedRoles?: UserRole[]; roleIds: string[] },
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }
  if (rule.allowedRoles) {
    return {
      error:
        'El flujo de repuestos no tiene lista de roles del sistema: se concede por rol, sin excepciones.',
    }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_part_state_allowed_roles', {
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

/** Mismo `AddRequirementInput` que vehículos; arranca en «solo avisa» (ver `addRequirement`). */
export async function addPartRequirement(
  stateId: string,
  input: AddRequirementInput,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_part_state_requirement', {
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
 * Agrega a una fase de Repuestos una **espera** a una fase de USA (E3): el repuesto no
 * entra a ella hasta que su vehículo llegó a esa fase. Gemela de `addVehicleStateWait`,
 * con la misma firma; el gate es el del flujo que espera, `flows.parts.write`. Nace en
 * «solo avisa».
 */
export async function addPartStateWait(
  stateId: string,
  waitStateId: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_part_state_wait', {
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

export async function setPartRequirementShape(
  requirementId: string,
  input: RequirementShapeInput,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_part_state_requirement_shape', {
    p_id: requirementId,
    p_min_files: input.minFiles,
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

export async function setPartRequirementBlocking(
  requirementId: string,
  isBlocking: boolean,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_part_state_requirement_blocking', {
    p_id: requirementId,
    p_is_blocking: isBlocking,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removePartRequirement(
  requirementId: string,
): Promise<PartStateActionResult> {
  const denied = await denyUnlessCanConfigPartStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_part_state_requirement', {
    p_id: requirementId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}
