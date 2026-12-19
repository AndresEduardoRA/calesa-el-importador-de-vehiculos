'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  describeFieldErrors,
  publishBlockReason,
  saveBlockReason,
  validatePublicProfileInput,
  type PublicProfileInput,
} from '@/features/configuracion/lib/public-profile'
import { SESSIONS_NOT_CLOSED_WARNING } from '@/features/configuracion/lib/block-warning'

export interface EquipoActionResult {
  ok?: boolean
  error?: string
  /**
   * La acción se hizo, pero queda algo por hacer a mano. Hoy: el usuario QUEDÓ bloqueado y no se pudieron cerrar sus sesiones
   * (`SESSIONS_NOT_CLOSED_WARNING`).
   */
  warning?: string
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
 * anti-bloqueo, que aborta la transacción si el sistema quedaría sin nadie capaz de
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
  // `set_user_blocked` devuelve `false` sólo cuando bloqueó y NO pudo cerrar las sesiones: el bloqueo no depende de ese cierre.
  const { data, error } = await supabase.rpc('set_user_blocked', {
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
  if (blocked && data === false) {
    return { ok: true, warning: SESSIONS_NOT_CLOSED_WARNING }
  }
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

const NO_PERMISSION_ON_PERSON =
  'No se pudo actualizar: no tenés permiso sobre esta persona.'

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
 *
 * **Apagar nunca se bloquea. Prender, para un asesor, exige que ya tenga
 * handle y WhatsApp público cargados** (`publishBlockReason`): sin ellos el
 * perfil simplemente no aparecería en el sitio. Lo decide el servidor leyendo
 * la fila, no lo que el cliente crea que hay. Los otros roles prenden igual:
 * para ellos el flag sólo habilita firmar guías.
 */
export async function setPublicProfile(
  userId: string,
  isPublic: boolean,
): Promise<EquipoActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()

  if (isPublic) {
    const { data: target, error: readError } = await supabase
      .from('profiles')
      .select('role, handle, public_whatsapp')
      .eq('id', userId)
      .maybeSingle()
    if (readError) {
      return { error: readError.message }
    }
    if (!target) {
      return { error: 'No se encontró a la persona.' }
    }
    const blocked = publishBlockReason(target)
    if (blocked) {
      return { error: blocked }
    }
  }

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
    return { error: NO_PERMISSION_ON_PERSON }
  }
  revalidatePath('/configuracion/equipo')
  // El formulario de guías lee `profiles.is_public_profile` para ofrecer
  // autor — mismo precedente que `setUserBlocked` revalidando `/configuracion`
  // porque el hub muestra metadata derivada.
  revalidatePath('/configuracion/sitio-web/guias')
  return { ok: true }
}

/**
 * Carga los datos públicos de un **asesor** (usuario, cargo, WhatsApp,
 * especialidades, «desde», orden) desde el drawer del equipo, sin SQL.
 *
 * Todo se decide acá, no en el cliente: `validatePublicProfileInput` es la
 * misma función que usa el formulario para avisar en vivo, pero el servidor la
 * corre de nuevo sobre lo que le llegó. Además:
 *  - sólo admin/dueño (`checkAdminOrOwner`, y por debajo las policies
 *    "profiles: admin/owner editar", que son quienes devuelven cero filas si
 *    el admin apunta al dueño o a sí mismo);
 *  - sólo sobre `role = 'advisor'` (el `UPDATE` también filtra por rol, así que
 *    un cambio de rol entre la lectura y la escritura no se cuela);
 *  - un asesor con el perfil activo no puede quedar sin handle ni WhatsApp
 *    (`saveBlockReason`);
 *  - un handle repetido (`profiles_handle_key`, 23505) vuelve como mensaje
 *    claro, no como el texto de Postgres.
 *  - el WhatsApp público se escribe también en `social_wa`: es un solo número
 *    y `/perfil` lo edita desde «Redes y contacto» (`updateSocial`).
 *
 * No se agrega ninguna revalidación del sitio: `trg_profiles_revalidate`
 * (20261009120000) ya avisa cuando cambia cualquiera de estas columnas.
 */
export async function updatePublicProfile(
  userId: string,
  input: PublicProfileInput,
): Promise<EquipoActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const result = validatePublicProfileInput(input)
  if (!result.ok) {
    return { error: describeFieldErrors(result.errors) }
  }

  const supabase = await createClient()
  const { data: target, error: readError } = await supabase
    .from('profiles')
    .select('role, is_public_profile')
    .eq('id', userId)
    .maybeSingle()
  if (readError) {
    return { error: readError.message }
  }
  if (!target) {
    return { error: 'No se encontró a la persona.' }
  }
  if (target.role !== 'advisor') {
    return {
      error:
        'Los datos del perfil público se cargan sólo para asesores: la página de asesores del sitio no lista a otros roles.',
    }
  }
  const blocked = saveBlockReason(target, result.data)
  if (blocked) {
    return { error: blocked }
  }

  const { data, error } = await supabase
    .from('profiles')
    // Un solo número: `social_wa` sigue a `public_whatsapp` (ver `updateSocial`).
    .update({ ...result.data, social_wa: result.data.public_whatsapp })
    .eq('id', userId)
    .eq('role', 'advisor')
    .select('id')
    .maybeSingle()
  if (error) {
    if (error.code === '23505') {
      return {
        error: 'Ese usuario (handle) ya lo usa otra persona. Probá con otro.',
      }
    }
    return { error: error.message }
  }
  if (!data) {
    return { error: NO_PERMISSION_ON_PERSON }
  }
  revalidatePath('/configuracion/equipo')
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
