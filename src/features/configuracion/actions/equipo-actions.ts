'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'

export interface EquipoActionResult {
  ok?: boolean
  error?: string
  result?: { leads_transferred: number; importer_id?: string }
}

/**
 * Le asigna un rol a una persona. **Una sola puerta para los dos casos**, que
 * es lo que hace `rbac_grant_role()`:
 *
 * - **rol de sistema** ⇒ cambio de rol BASE. La RPC escribe `profiles.role` y
 *   deja que el sincronizador de la Fase 1 borre el rol anterior e inserte el
 *   nuevo. Por eso reemplaza en vez de acumular: la versión ingenua —degradar
 *   el primario a secundario— dejaba a un admin pasado a asesor conservando
 *   sus permisos, porque los permisos son la UNIÓN de los de todos los roles y
 *   una unión no resta.
 * - **rol aditivo** ⇒ una fila más, que sobrevive a los cambios de rol base.
 *
 * Reemplaza a `set_user_role()`: mismo efecto sobre el rol base y misma
 * población habilitada (la dominancia reproduce el candado hardcodeado "un
 * admin no otorga owner"), pero con un solo camino, el gate por clave
 * `rbac.user_role.write` y registro en `audit_logs`.
 */
export async function grantRole(
  userId: string,
  roleId: string,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('rbac_grant_role', {
    p_user_id: userId,
    p_role_id: roleId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/equipo')
  return { ok: true }
}

/**
 * Le quita un rol **aditivo** a una persona. Un rol de sistema no se revoca
 * —dejaría a la persona sin rol base—: se reemplaza con `grantRole()`.
 *
 * La autorrevocación está permitida a propósito: es el mecanismo para pasarle
 * la administración a otra persona. Lo único que la frena es el invariante de
 * §9.1, que aborta la transacción si el sistema quedaría sin nadie capaz de
 * administrar permisos.
 */
export async function revokeRole(
  userId: string,
  roleId: string,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('rbac_revoke_role', {
    p_user_id: userId,
    p_role_id: roleId,
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/equipo')
  return { ok: true }
}

export async function setUserBlocked(
  userId: string,
  blocked: boolean,
  reason: string | null,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('set_user_blocked', {
    p_user_id: userId,
    p_blocked: blocked,
    ...(reason != null ? { p_reason: reason } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/equipo')
  // El hub cuenta `profiles.is_blocked` para el badge de la tarjeta
  // "Equipo" (`getConfigHubMetadata`) — mismo precedente que
  // `formula-actions.ts` revalidando `/configuracion` porque el hub muestra
  // esa metadata.
  revalidatePath('/configuracion')
  return { ok: true }
}

export async function reassignAdvisor(
  advisorId: string,
  toAdvisorId: string | null,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('reassign_advisor', {
    p_advisor_id: advisorId,
    ...(toAdvisorId ? { p_to_advisor_id: toAdvisorId } : {}),
  })
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/equipo')
  return {
    ok: true,
    result: data as { leads_transferred: number; importer_id: string },
  }
}

/**
 * Prende/apaga `profiles.is_public_profile` — el toggle "Perfil público del
 * sitio" de `PersonDrawer`. Escritura directa contra la tabla, sin RPC: las
 * policies "profiles: admin editar" / "profiles: owner editar" ya dejan que
 * admin/owner editen cualquier columna de otra fila (menos `role`/
 * `is_blocked`/`is_active`, que esas sí tienen su propio candado), mismo
 * criterio que `setImporterProfile()` acá abajo escribiendo `app_settings`
 * directo. Ver `docs/DECISIONES.md` (2026-09-15, "Firmar una guía vs.
 * aparecer como asesor: un solo permiso, no dos") para qué implica prender
 * este flag y por qué no se dividió en dos.
 */
export async function setPublicProfile(
  userId: string,
  isPublic: boolean,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('profiles')
    .update({ is_public_profile: isPublic })
    .eq('id', userId)
    .select('id')
    .maybeSingle()
  if (error) {
    return { error: error.message }
  }
  if (!data) {
    // La policy "profiles: admin editar" excluye filas `role = 'owner'`: un
    // admin que intente esto sobre el dueño no rompe nada, pero el UPDATE
    // afecta cero filas sin que Supabase lo reporte como error — sin este
    // chequeo el toggle parecería haber funcionado sin haber tocado nada.
    return {
      error: 'No se pudo actualizar: no tenés permiso sobre esta persona.',
    }
  }
  revalidatePath('/configuracion/equipo')
  // El formulario de guías lee `profiles.is_public_profile` para ofrecer
  // autor — mismo precedente que `setUserBlocked` revalidando `/configuracion`
  // porque el hub muestra metadata derivada.
  revalidatePath('/configuracion/sitio-web/guias')
  return { ok: true }
}

export async function setImporterProfile(
  profileId: string | null,
): Promise<EquipoActionResult> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('app_settings')
    .update({ importer_profile_id: profileId })
    .eq('id', 1)
  if (error) {
    return { error: error.message }
  }
  revalidatePath('/configuracion/equipo')
  return { ok: true }
}
