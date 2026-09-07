'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { denyUnlessCanConfigStates } from '@/features/configuracion/queries/state-config-permissions'

/**
 * La mitad documental de `/configuracion/flujos`: qué documento pide cada fase
 * para dejar entrar un vehículo, y el nombre visible del catálogo de tipos.
 *
 * **Es la primera escritura del repo sobre `vehicle_state_requirements`.** La
 * tabla existía desde el principio y sus 9 usos eran todos `SELECT`; la RLS
 * (`"vehicle_state_requirements: gestionar"`) y el permiso
 * (`logistics.state_config.write`) ya estaban listos y sin nadie del otro lado.
 *
 * Las cuatro pasan por RPC `SECURITY DEFINER` por la misma razón que las de
 * `vehicle-state-actions.ts`: `audit_logs` no admite `insert` desde una server
 * action. Ver `20260907150000_config_state_requirement_rpcs.sql`.
 *
 * `revalidatePath('/', 'layout')` acompaña siempre: un requisito no lo lee sólo
 * esta pantalla — `computeDocumentProgress` alimenta el medidor
 * `aprobados/esperados` en la ficha del vehículo, el drawer, el tablero y
 * Archivos, y `computeTransitionBlock` decide si un vehículo puede avanzar.
 */
function revalidateFlujos() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

export interface RequirementActionResult {
  ok?: boolean
  error?: string
}

/**
 * Agrega un requisito a una fase.
 *
 * **Arranca en `solo avisa` y el formulario no ofrece otra cosa**: promover a
 * bloqueante es una segunda acción explícita (`setRequirementBlocking`), porque
 * un `is_blocking = true` de más hace que `change_vehicle_state()` **rechace
 * transiciones en producción** a todo vehículo sin ese documento aprobado. Es
 * el riesgo alto que §D/G2 marca, y la forma de no correrlo por accidente es
 * que agregar y bloquear sean dos gestos distintos.
 */
export async function addRequirement(
  stateId: string,
  documentTypeId: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_state_requirement', {
    p_state_id: stateId,
    p_document_type_id: documentTypeId,
    p_is_blocking: false,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/** Cambia `bloquea` ⇄ `solo avisa`. La operación de más riesgo de la pantalla. */
export async function setRequirementBlocking(
  requirementId: string,
  isBlocking: boolean,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_state_requirement_blocking', {
    p_id: requirementId,
    p_is_blocking: isBlocking,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removeRequirement(
  requirementId: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('remove_state_requirement', {
    p_id: requirementId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Renombra el **nombre visible** de un tipo de documento (Decisión 2).
 *
 * Lo que se edita es `document_types.name`, que es display puro. La identidad
 * es `id` (uuid): es a lo que apuntan `vehicle_documents.document_type_id` y
 * `vehicle_state_requirements.document_type_id`, y **ninguna query del repo
 * busca un tipo por nombre** (los filtros son por `id` o por `is_active`).
 * Por eso renombrar no reescribe ninguna referencia ni rompe ningún requisito.
 *
 * Las tres validaciones —vacío, duplicado, espacios al borde— viven en la RPC,
 * que es la única puerta que no se puede saltear. Acá se recorta antes de
 * mandar sólo para no hacer el viaje cuando el campo quedó en blanco.
 */
export async function renameDocumentType(
  documentTypeId: string,
  name: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const trimmed = name.trim()
  if (!trimmed) {
    return { error: 'El nombre del tipo de documento no puede estar vacío.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('rename_document_type', {
    p_id: documentTypeId,
    p_name: trimmed,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}
