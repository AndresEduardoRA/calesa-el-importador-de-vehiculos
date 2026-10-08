'use server'

import { revalidatePath } from 'next/cache'
import { conflictFlag } from '@/lib/db-conflict'
import { createClient } from '@/lib/supabase/server'
import {
  denyUnlessCanConfigStates,
  denyUnlessCanWriteCatalog,
} from '@/features/configuracion/queries/state-config-permissions'

/**
 * La mitad documental de `/configuracion/flujos`: qué documento pide cada fase
 * para dejar entrar un vehículo, y la administración del catálogo de tipos
 * (nombre, alta, jubilar/reactivar, orden y borrado de huérfanos).
 *
 * **Es la primera escritura del repo sobre `vehicle_state_requirements`.** La
 * tabla existía desde el principio y sus 9 usos eran todos `SELECT`; la RLS
 * (`"vehicle_state_requirements: gestionar"`) y el permiso
 * (`logistics.state_config.write`) ya estaban listos y sin nadie del otro lado.
 *
 * Todas pasan por RPC `SECURITY DEFINER` por la misma razón que las de
 * `vehicle-state-actions.ts`: `audit_logs` no admite `insert` desde una server
 * action. Ver `20260907150000_config_state_requirement_rpcs.sql` (requisitos y
 * renombre), `20260915110000_document_type_catalog_rpcs.sql` (alta, jubilar/
 * reactivar, reordenar) y `20260922110000` (borrado seguro).
 *
 * **Dos gates distintos a propósito.** Los requisitos de fase van con
 * `denyUnlessCanConfigStates` (`logistics.state_config.write`); todo lo que
 * toca `document_types` —renombrar, alta/jubilar/reordenar/borrar— va con
 * `denyUnlessCanWriteCatalog` (`logistics.catalog.write`), que es la clave que
 * de verdad protege esa tabla. Hoy ambas dan owner+admin, pero no hay que
 * comparar roles a mano ni asumir que coinciden para siempre.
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
  /** `PT409`: otra pestaña cambió lo que se estaba editando (hoy, sólo el umbral). */
  conflict?: true
}

/**
 * Input de alta — A6: un requisito es de documento (con formatos y cantidad
 * mínima/máxima opcionales) o de dato (`fieldKey` del catálogo de
 * `flow-fields.ts`). `addRequirement` no normaliza nada: lo que no aplica al
 * `kind` elegido (p.ej. `minFiles` en un requisito de dato) lo descarta la
 * propia RPC.
 */
export interface AddRequirementInput {
  kind: 'document' | 'field'
  documentTypeId?: string
  fieldKey?: string
  isBlocking?: boolean
  notes?: string
  minFiles?: number
  maxFiles?: number | null
  allowedMimeTypes?: string[] | null
  /**
   * El umbral (%) de un dato cuya clave lo toma (20261008130000): hoy «Chapería pagada (umbral)»
   * (`fieldTakesThreshold`, 20261008140000). Obligatorio para ella, prohibido para las demás.
   */
  thresholdPct?: number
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
  input: AddRequirementInput,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  // Las claves que se omiten caen en el DEFAULT NULL de la RPC — mismo
  // resultado que mandar `null` explícito, sin chocar con
  // `exactOptionalPropertyTypes` (CLAUDE.md: spreads condicionales).
  const supabase = await createClient()
  const { error } = await supabase.rpc('add_state_requirement', {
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
    ...(input.thresholdPct != null
      ? { p_threshold_pct: input.thresholdPct }
      : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Agrega a una fase de USA una **espera** a una fase del flujo de Repuestos (E3,
 * docs/flujos-por-origen.md §3.2): un requisito `kind = 'wait'` que se cumple cuando
 * los repuestos del vehículo llegaron a esa fase. Es una RPC aparte y no un `kind`
 * más de `addRequirement` (§3.2: la firma de `add_state_requirement` está en
 * producción).
 *
 * **Nace en «solo avisa»**, como todo requisito: hacerla bloquear es el segundo gesto
 * explícito (`setRequirementBlocking`, que ya sabe nombrarla en la auditoría) porque
 * una espera bloqueante de más frena vehículos reales. El gate es el del flujo que
 * ESPERA: `logistics.state_config.write`.
 */
export async function addVehicleStateWait(
  stateId: string,
  waitStateId: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('add_vehicle_state_wait', {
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

/** Reemplazo completo de cantidad/formato de un requisito `kind = 'document'`. */
export interface RequirementShapeInput {
  minFiles: number
  maxFiles: number | null
  allowedMimeTypes: string[] | null
}

/**
 * Edita cantidad/formato de un requisito documental ya creado. No cambia
 * `is_blocking` (eso es `setRequirementBlocking`) ni `kind`/`documentTypeId`/
 * `fieldKey` (no se puede: hay que quitar y volver a crear). No saca de la
 * fase a los vehículos que ya están adentro — `change_vehicle_state()` sólo
 * evalúa requisitos al entrar.
 */
export async function setRequirementShape(
  requirementId: string,
  input: RequirementShapeInput,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  // Omitir max_files/allowed_mime_types cuando son null da el mismo resultado
  // que mandarlos: la RPC los declara DEFAULT NULL (reemplazo completo, §1.2
  // de la migración — NULL es un valor real, "sin tope"/"lo que acepte el
  // bucket", no "no tocar").
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_state_requirement_shape', {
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

/**
 * Cambia el % de un requisito con umbral (`set_state_requirement_threshold`, paso 3b de
 * chapería). `expectedThresholdPct` es el % que la pantalla mostraba: si otra pestaña lo cambió,
 * la base contesta `PT409` y la pantalla pide recargar. No mueve a nadie de fase: un vehículo que
 * ya está adentro y deja de cumplir queda «fuera de regla». El «cuántos quedarían» lo pregunta la
 * pantalla antes de llamar acá.
 */
export async function setRequirementThreshold(
  requirementId: string,
  thresholdPct: number,
  expectedThresholdPct: number,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_state_requirement_threshold', {
    p_id: requirementId,
    p_threshold_pct: thresholdPct,
    p_expected_threshold_pct: expectedThresholdPct,
  })
  if (error) {
    return { error: error.message, ...conflictFlag(error) }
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
 * Renombra el **nombre visible** de un tipo de documento.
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
  const denied = await denyUnlessCanWriteCatalog()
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

/**
 * Alta de tipo de documento. Gate por `logistics.catalog.write`
 * (`denyUnlessCanWriteCatalog`), no por `logistics.state_config.write`: es la
 * clave que de verdad protege `document_types` (ver el comentario de
 * `denyUnlessCanWriteCatalog`).
 */
export async function createDocumentType(
  name: string,
  description?: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const trimmed = name.trim()
  if (!trimmed) {
    return { error: 'El nombre del tipo de documento no puede estar vacío.' }
  }

  const supabase = await createClient()
  const trimmedDescription = description?.trim()
  const { error } = await supabase.rpc('create_document_type', {
    p_name: trimmed,
    ...(trimmedDescription ? { p_description: trimmedDescription } : {}),
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Jubilar (`false`) o reactivar (`true`) un tipo de documento. No pregunta acá
 * cuántas fases o documentos lo usan: eso lo tiene que decir la pantalla
 * *antes* de llamar a esto, no la acción — ver `state-requirements-section.tsx`.
 */
export async function setDocumentTypeActive(
  documentTypeId: string,
  isActive: boolean,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('set_document_type_active', {
    p_id: documentTypeId,
    p_is_active: isActive,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Mover un tipo de documento en el orden: intercambia su `sort_order` con el
 * de otro (el vecino de arriba/abajo). Swap, no un número suelto — ver
 * `swap_document_type_sort_order` en
 * `20260915110000_document_type_catalog_rpcs.sql` para por qué.
 */
export async function swapDocumentTypeOrder(
  idA: string,
  idB: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('swap_document_type_sort_order', {
    p_id_a: idA,
    p_id_b: idB,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Borra físicamente un tipo sólo si la RPC confirma que no lo referencia
 * ningún requisito ni ninguna fila de `vehicle_documents` — incluso filas con
 * borrado suave. La UI anticipa esa condición, pero la base vuelve a comprobar
 * todo bajo candado para cubrir carreras y callers externos.
 */
export async function deleteDocumentType(
  documentTypeId: string,
): Promise<RequirementActionResult> {
  const denied = await denyUnlessCanWriteCatalog()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { error } = await supabase.rpc('delete_document_type', {
    p_id: documentTypeId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}
