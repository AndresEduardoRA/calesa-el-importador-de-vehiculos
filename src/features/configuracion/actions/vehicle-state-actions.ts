'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { conflictFlag } from '@/lib/db-conflict'
import { denyUnlessCanConfigStates } from '@/features/configuracion/queries/state-config-permissions'
import type { Json, UserRole } from '@/types/database'
import { num, s } from './form-helpers'

/**
 * Escrituras de la pantalla `/configuracion/flujos`.
 *
 * **Todas pasan por RPC, no por PostgREST.** No es preferencia de estilo:
 * la policy `"audit_logs: nadie inserta directo"` (`WITH CHECK (false)`)
 * rechaza cualquier `insert` del rol `authenticated`, que es con el que corre
 * una server action. Auditar desde acá es imposible, así que la mutación y su
 * fila de `audit_logs` viven juntas dentro de una función `SECURITY DEFINER`,
 * en la misma transacción — el mismo reparto que `role-actions.ts`.
 *
 * Acá no se replica ninguna regla del servidor: el gate (la clave
 * `logistics.state_config.write`, la misma que exigen las policies
 * `vehicle_states: owner CRUD` y `vehicle_state_transitions: owner CRUD` —
 * nombre viejo, ya no es sólo owner desde
 * `20260912110000_admin_vehicle_state_config_write.sql`) y las validaciones
 * viven en la BD y se aplican igual si alguien llama la RPC por fuera de
 * esta UI.
 *
 * Ver `supabase/migrations/20260907140001_config_vehicle_state_rpcs.sql`,
 * `20260912110000_admin_vehicle_state_config_write.sql` (admin igualado a
 * owner) y `20260922110000_customize_vehicle_states_and_delete_document_types.sql`
 * (patch completo de una fase).
 *
 * **Por qué revalidan `('/', 'layout')` y no sólo su propia ruta.** Un estado
 * de vehículo no es dato de esta pantalla: `vehicle_states` lo leen ~30
 * archivos, casi todos en `features/logistica` (el tablero, la lista, los
 * filtros, el stepper del vehículo, Medición…), más `src/components/ui/
 * filter-bar.tsx` y la ficha de vehículo — repartidos entre los grupos de ruta
 * `(dashboard)` y `(logistica)`. Con `revalidatePath('/configuracion/flujos')`
 * a secas, renombrar una fase dejaba el nombre viejo en todas esas pantallas
 * hasta que alguien recargara a mano. Es el mismo caso y el mismo remedio que
 * `settings-actions.ts` ya documenta para el tipo de cambio y para el TTL de
 * "visto": el dato vive en todas las rutas, no en una página.
 */

/**
 * Invalida la pantalla propia **y** todo lo que lee `vehicle_states`. Las dos
 * llamadas hacen falta: `('/', 'layout')` no alcanza a la propia ruta con
 * `dynamic = 'force-dynamic'` de forma fiable, y la ruta propia sola no alcanza
 * a logística.
 */
function revalidateFlujos() {
  revalidatePath('/configuracion/flujos')
  revalidatePath('/', 'layout')
}

export interface VehicleStateActionResult {
  ok?: boolean
  error?: string
  /** El error es el conflicto de edición concurrente (PT409): ofrecer «Recargar». */
  conflict?: boolean
}

/**
 * `FormData` se parsea acá porque es el borde del formulario; a la RPC van los
 * valores ya coercionados. Un `name` vacío lo rechaza la propia función con
 * `23514`, no el `NOT NULL` de la tabla.
 */
export async function createState(
  formData: FormData,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const color = s(formData.get('color'))
  const description = s(formData.get('description'))

  const { error } = await supabase.rpc('create_vehicle_state', {
    p_name: s(formData.get('name')) ?? '',
    // Spreads condicionales por `exactOptionalPropertyTypes`: omitir el
    // parámetro deja que Postgres aplique su DEFAULT, que es justo lo que
    // queremos (color → '#6b7280', description → NULL).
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
 * El patch es parcial y viaja como JSON: la action aporta la allowlist en
 * compile-time y la RPC la repite en runtime. Propiedad ausente significa "no
 * tocar"; `null` explícito limpia los campos anulables.
 */
export async function updateState(
  id: string,
  patch: {
    name?: string
    description?: string | null
    color?: string
    icon?: string | null
    is_initial?: boolean
    is_final?: boolean
    allowed_roles?: UserRole[]
    sort_order?: number
    is_active?: boolean
    is_logistics_phase?: boolean
    /** `null` hereda el default; `0` desactiva la alerta para esta fase. */
    stale_after_days?: number | null
    is_public_listing?: boolean
    is_client_visible?: boolean
    client_label?: string | null
    client_description?: string | null
    /** Marcarla desmarca la que lo estaba, en la misma transacción (B5). */
    counts_as_parts_arrival?: boolean
  },
  /**
   * `updated_at` que el cliente tenía cuando dibujó el formulario. Si en la
   * base cambió, la RPC aborta con PT409 (conflicto, ver `@/lib/db-conflict`) en vez de pisar el cambio ajeno: es
   * el caso de dos pestañas abiertas sobre la misma fase, donde el `onBlur`
   * del inspector reenvía el valor viejo. Omitirlo desactiva el chequeo.
   */
  expectedUpdatedAt?: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('update_vehicle_state', {
    p_id: id,
    // JSON conserva la diferencia clave del editor completo: propiedad
    // ausente = no tocar; propiedad presente con null = limpiar un nullable.
    // El cast no amplía el input: `patch` ya es la allowlist TypeScript y la
    // RPC vuelve a aplicar su propia allowlist en runtime.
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

/**
 * Reordenar por arrastre. **Una llamada, una transacción, una fila de
 * auditoría** — no N `updateState`.
 *
 * Es el punto entero de que exista `reorder_vehicle_states`: arrastrar una fase
 * entre 24 mueve muchas a la vez, y hacerlo con `update_vehicle_state` serían N
 * transacciones (cada una con su ventana para que otro escriba en el medio), N
 * filas de auditoría por UN gesto del usuario, y un bloqueo optimista por fila
 * que no dice nada sobre lo único que importa acá: si la LISTA quedó vieja.
 *
 * `orderedIds` es el grupo que se arrastró, en su orden nuevo — la cadena, las
 * salidas o los jubilados, no las 24 fases. Que la lista sea parcial es el caso
 * normal: la RPC permuta los `sort_order` que esos ids ya ocupaban y no toca
 * ninguna fila de afuera.
 *
 * Acá no se valida nada de eso: los ids repetidos (23514), los inexistentes
 * (23503) y el permiso (42501) los decide la RPC, que se aplica igual si
 * alguien la llama por PostgREST salteándose esta UI. Ver el comentario de
 * archivo.
 */
export async function reorderStates(
  orderedIds: string[],
  /**
   * El `updated_at` más nuevo de las filas reordenadas, tal como el cliente las
   * vio (`expectedListVersion()` de `lib/state-reorder`). Es el bloqueo
   * optimista a nivel LISTA: si en la base cambió cualquiera de ellas, la RPC
   * aborta con PT409 en vez de pisar el arrastre ajeno. Omitirlo desactiva el
   * chequeo.
   */
  expectedUpdatedAt?: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('reorder_vehicle_states', {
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

export async function addTransition(
  fromStateId: string,
  toStateId: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('add_vehicle_state_transition', {
    p_from_state_id: fromStateId,
    p_to_state_id: toStateId,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

export async function removeTransition(
  id: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('remove_vehicle_state_transition', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * Borrado real de una fase. Sólo se cumple si `delete_vehicle_state` (RPC)
 * confirma las cuatro condiciones de negocio (sin vehículos, sin
 * autoclasificación de subasta, sin historial, no inicial) — acá no se
 * replica ninguna, la RPC las reafirma igual si alguien la llama por fuera de
 * esta UI. `flujos-screen.tsx` calcula la vista previa del motivo con
 * `stateDeletionBlockers()` antes de llegar hasta acá, pero el rechazo real
 * (y su mensaje con el número concreto) siempre sale de la RPC.
 */
export async function deleteState(
  id: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('delete_vehicle_state', {
    p_id: id,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * La regla de roles de UNA transición (A7, docs/repuestos-y-flujos.md §4.2):
 * su lista propia del enum (`allowedRoles`, `null` = «usar la regla de la
 * fase») más los roles adicionales concedidos (`roleIds`, reemplazo completo).
 *
 * Acá no se replica nada: el gate (`logistics.state_config.write`), la
 * dominancia sobre cada rol que se agrega o se quita (42501 con las claves que
 * faltan), «filas puente sólo con lista propia» (22023) y «sólo roles
 * no-sistema» (23514) los decide `set_vehicle_transition_roles`, que además
 * audita (`transition_updated`) y es idempotente.
 */
export async function setTransitionRoles(
  id: string,
  allowedRoles: UserRole[] | null,
  roleIds: string[],
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error } = await supabase.rpc('set_vehicle_transition_roles', {
    p_id: id,
    // El generador de tipos no marca nullable el parámetro; la RPC lo
    // documenta: NULL = «usar la regla de la fase».
    p_allowed_roles: allowedRoles as UserRole[],
    p_role_ids: roleIds,
  })
  if (error) {
    return { error: error.message }
  }

  revalidateFlujos()
  return { ok: true }
}

/**
 * La regla de roles de una FASE: los roles adicionales
 * (`set_vehicle_state_allowed_roles`, reemplazo completo, con dominancia) y,
 * si cambió, la lista del enum (`update_vehicle_state`, con el bloqueo
 * optimista de `updateState`). Son dos RPC y no una transacción: se llama
 * primero a la que puede rechazar por dominancia, para que el fallo común no
 * deje nada a medias, y si la segunda falla el mensaje dice qué quedó
 * guardado.
 */
export async function setStateRoleRule(
  stateId: string,
  rule: { allowedRoles?: UserRole[]; roleIds: string[] },
  expectedUpdatedAt?: string,
): Promise<VehicleStateActionResult> {
  const denied = await denyUnlessCanConfigStates()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  const { error: grantError } = await supabase.rpc(
    'set_vehicle_state_allowed_roles',
    { p_state_id: stateId, p_role_ids: rule.roleIds },
  )
  if (grantError) {
    return { error: grantError.message }
  }

  if (rule.allowedRoles) {
    const { error } = await supabase.rpc('update_vehicle_state', {
      p_id: stateId,
      p_patch: { allowed_roles: rule.allowedRoles } as Json,
      ...(expectedUpdatedAt !== undefined
        ? { p_expected_updated_at: expectedUpdatedAt }
        : {}),
    })
    if (error) {
      revalidateFlujos()
      return {
        error: `Los roles adicionales se guardaron, pero «los asesores también pueden» no: ${error.message}`,
        ...conflictFlag(error),
      }
    }
  }

  revalidateFlujos()
  return { ok: true }
}
