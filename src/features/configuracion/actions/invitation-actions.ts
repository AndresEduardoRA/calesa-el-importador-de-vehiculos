'use server'

import { headers } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { conflictFlag } from '@/lib/db-conflict'
import { checkAdminOrOwner } from '@/features/auth/lib/auth'
import {
  ALREADY_ACCEPTED_MESSAGE,
  MARK_SENT_FAILED_WARNING,
  REVOKE_USER_NOT_DELETED_WARNING,
  RESEND_FAILED_MESSAGE,
  inviteErrorMessage,
  inviteRedirectUrl,
  isValidInviteEmail,
  normalizeInviteEmail,
} from '@/features/configuracion/lib/invitations'
import { resolveRequestOrigin } from '@/lib/request-origin'

/**
 * Invitar, reenviar y revocar (alta sólo por invitación, docs/DECISIONES.md, 2026-11-06).
 *
 * El ORDEN es lo que importa, y es el mismo en las tres:
 *   1. `checkAdminOrOwner()`;
 *   2. la RPC, con la SESIÓN DEL USUARIO — ése es el gate real (`rbac.user_role.write` y la dominancia del rol, en la base);
 *   3. sólo si salió bien, el cliente de servicio (`auth.admin`), que es lo único que puede mandar el correo o borrar un
 *      usuario de auth. Nunca sale de este archivo y nunca corre antes de que la RPC haya dicho que sí;
 *   4. `revalidatePath` en toda rama de éxito (también la de aviso): el cliente no vuelve a refrescar.
 *
 * El rol de la persona NO viaja al correo ni al metadata: queda en `team_invitations` y la base lo aplica al aceptar.
 */
export interface InvitationActionResult {
  ok?: boolean
  error?: string
  /** Se hizo, pero queda algo a mano. */
  warning?: string
  /** El estado cambió por otro lado (PT409 o ya aceptada): la lista se revalidó. */
  conflict?: boolean
}

const EQUIPO_PATH = '/configuracion/equipo'

async function requestOrigin(): Promise<string | null> {
  const h = await headers()
  return resolveRequestOrigin({
    origin: h.get('origin'),
    host: h.get('host'),
    forwardedHost: h.get('x-forwarded-host'),
    forwardedProto: h.get('x-forwarded-proto'),
  })
}

export async function inviteMember(
  email: string,
  roleId: string,
): Promise<InvitationActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const normalized = normalizeInviteEmail(email)
  if (!isValidInviteEmail(normalized)) {
    return { error: 'Escribe un correo válido.' }
  }
  const origin = await requestOrigin()
  if (!origin) {
    return {
      error: 'No se pudo determinar la dirección del panel para el enlace.',
    }
  }

  const supabase = await createClient()
  const { data: invitationId, error } = await supabase.rpc(
    'team_invitation_create',
    { p_email: normalized, p_role_id: roleId },
  )
  if (error || !invitationId) {
    return {
      error: error?.message ?? 'No se pudo crear la invitación.',
      ...conflictFlag(error),
    }
  }

  const { error: sendError } =
    await createAdminClient().auth.admin.inviteUserByEmail(normalized, {
      redirectTo: inviteRedirectUrl(origin),
    })
  if (sendError) {
    // GoTrue deshizo el usuario (misma transacción que el correo): la invitación no salió, se retira.
    await supabase.rpc('team_invitation_revoke', {
      p_id: invitationId,
      p_reason: 'envio_fallido',
    })
    revalidatePath(EQUIPO_PATH)
    return { error: inviteErrorMessage(sendError.code) }
  }

  revalidatePath(EQUIPO_PATH)
  return { ok: true }
}

export async function resendInvitation(
  invitationId: string,
): Promise<InvitationActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }
  const origin = await requestOrigin()
  if (!origin) {
    return {
      error: 'No se pudo determinar la dirección del panel para el enlace.',
    }
  }

  const supabase = await createClient()
  const { data: email, error } = await supabase.rpc('team_invitation_resend', {
    p_id: invitationId,
  })
  if (error || !email) {
    if (error?.code) {
      revalidatePath(EQUIPO_PATH)
    }
    return {
      error: error?.message ?? 'No se pudo reenviar la invitación.',
      ...conflictFlag(error),
    }
  }

  const { error: sendError } =
    await createAdminClient().auth.admin.inviteUserByEmail(email, {
      redirectTo: inviteRedirectUrl(origin),
    })
  if (sendError) {
    if (sendError.code === 'email_exists') {
      // Aceptó mientras tanto: ya no hay nada que reenviar.
      revalidatePath(EQUIPO_PATH)
      return { error: ALREADY_ACCEPTED_MESSAGE, conflict: true }
    }
    return {
      error:
        sendError.code === 'over_email_send_rate_limit'
          ? inviteErrorMessage(sendError.code)
          : RESEND_FAILED_MESSAGE,
    }
  }

  // El reenvío salió: recién ahora se registra (un correo fallido no deja «enviada hace 0 min»).
  const { error: markError } = await supabase.rpc('team_invitation_mark_sent', {
    p_id: invitationId,
  })
  revalidatePath(EQUIPO_PATH)
  if (markError) {
    return { ok: true, warning: MARK_SENT_FAILED_WARNING }
  }
  return { ok: true }
}

export async function revokeInvitation(
  invitationId: string,
): Promise<InvitationActionResult> {
  const denied = await checkAdminOrOwner()
  if (denied) {
    return { error: denied }
  }

  const supabase = await createClient()
  const { data: authUserId, error } = await supabase.rpc(
    'team_invitation_revoke',
    { p_id: invitationId },
  )
  if (error) {
    if (error.code) {
      revalidatePath(EQUIPO_PATH)
    }
    return { error: error.message, ...conflictFlag(error) }
  }

  if (authUserId) {
    const { error: deleteError } =
      await createAdminClient().auth.admin.deleteUser(authUserId)
    if (deleteError) {
      // El enlace igual no sirve: aceptar exige una invitación pendiente y ya no la hay.
      revalidatePath(EQUIPO_PATH)
      return { ok: true, warning: REVOKE_USER_NOT_DELETED_WARNING }
    }
  }

  revalidatePath(EQUIPO_PATH)
  return { ok: true }
}
