'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

/**
 * Las cuatro RPC de escritura de roles (§4.5). **Son la única puerta**: las
 * tablas `roles` / `role_permissions` / `user_roles` / `permissions` no tienen
 * política ni `GRANT` de escritura para nadie, así que un `insert` directo por
 * PostgREST devuelve `42501` antes siquiera de evaluar RLS.
 *
 * Acá no se replica ninguna regla del servidor: el gate de permiso
 * (`rbac.role.write`), la dominancia (§4.5), la inmutabilidad de `key` /
 * `is_system` y el invariante anti-bloqueo (§9.1) viven en la base y se
 * aplican igual si alguien llama la RPC por fuera de esta UI. Lo que la UI
 * hace es **anticiparlos** —controles deshabilitados con el motivo visible—
 * para que nadie descubra la regla recibiendo un error.
 *
 * Los mensajes de error de las RPC están escritos para leerse tal cual (nombran
 * las claves que faltan, a cuánta gente está asignado el rol, etc.), así que se
 * devuelven sin reescribir.
 */

const ROLES_PATH = '/configuracion/roles'
const EQUIPO_PATH = '/configuracion/equipo'

export interface RoleActionResult {
  ok?: boolean
  error?: string
  roleId?: string
}

/**
 * Crea un rol **aditivo** con su conjunto inicial de permisos.
 *
 * `is_system` no es parámetro de la RPC: los roles creados desde la aplicación
 * son siempre aditivos, y por el guardarraíl `is_primary ⟺ is_system` solo
 * pueden asignarse como secundarios. Esa es la forma del caso de uso (P1): las
 * capacidades se **suman** a un rol base que sigue siendo el enum.
 *
 * `permissionKeys` es una copia al momento de crear si la pantalla partió de
 * una plantilla: no hay herencia ni vínculo posterior con el rol base.
 */
export async function createRole(input: {
  key: string
  name: string
  description: string | null
  color: string | null
  sortOrder: number
  permissionKeys: string[]
}): Promise<RoleActionResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('rbac_create_role', {
    p_key: input.key,
    p_name: input.name,
    p_sort_order: input.sortOrder,
    p_permission_keys: input.permissionKeys,
    ...(input.description != null ? { p_description: input.description } : {}),
    ...(input.color != null ? { p_color: input.color } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(ROLES_PATH)
  // El drawer de /configuracion/equipo también puede crear un rol aditivo
  // (para asignárselo a alguien sin salir del drawer): sin esto, el nuevo
  // rol no llegaría a los props de esa pantalla hasta la próxima navegación.
  revalidatePath(EQUIPO_PATH)
  return { ok: true, roleId: data }
}

/**
 * Edita los **metadatos** de un rol: nombre visible, descripción, color y
 * orden. Vale también para los roles de sistema, que es todo lo cosmético que
 * §4.3 les permite cambiar.
 *
 * `key` e `is_system` no son parámetros de la RPC —y además un trigger los
 * bloquea—: la `key` es lo que empareja la cookie de perspectiva con el rol, y
 * renombrarla dejaría esas cookies apuntando a un rol inexistente.
 *
 * Semántica de los nulos, que es la de la RPC: `description` y `color` en NULL
 * **borran** el valor; `sortOrder` siempre se manda (la columna es NOT NULL).
 */
export async function updateRole(input: {
  roleId: string
  name: string
  description: string | null
  color: string | null
  sortOrder: number
}): Promise<RoleActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('rbac_update_role', {
    p_role_id: input.roleId,
    p_name: input.name,
    p_sort_order: input.sortOrder,
    ...(input.description != null ? { p_description: input.description } : {}),
    ...(input.color != null ? { p_color: input.color } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(ROLES_PATH)
  return { ok: true }
}

/**
 * Borra un rol aditivo. La RPC rechaza los roles de sistema (11 funciones de
 * fan-out nombran sus `key` literalmente y dejarían de notificar en silencio),
 * los que estén asignados a alguien, y —desde A7— los que tengan poder de
 * avance concedido en alguna fase o transición del flujo de vehículos (el
 * mensaje nombra cada una).
 */
export async function deleteRole(roleId: string): Promise<RoleActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('rbac_delete_role', {
    p_role_id: roleId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(ROLES_PATH)
  return { ok: true }
}

/**
 * Reemplaza **completo** el conjunto de permisos de un rol; no es un diff. Es
 * el contrato que pide una matriz con guardado explícito, y es idempotente:
 * reenviar el mismo conjunto no escribe ni audita.
 *
 * La dominancia se exige **antes y después** (§4.5): no se puede tocar un rol
 * que no se domina —eso impediría vaciar el rol `owner`— ni dejarlo con claves
 * que no se poseen.
 */
export async function setRolePermissions(
  roleId: string,
  permissionKeys: string[],
): Promise<RoleActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('rbac_set_role_permissions', {
    p_role_id: roleId,
    p_permission_keys: permissionKeys,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath(ROLES_PATH)
  return { ok: true }
}
