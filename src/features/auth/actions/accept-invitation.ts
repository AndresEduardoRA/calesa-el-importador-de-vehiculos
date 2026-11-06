'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { validateNewPassword } from '@/features/auth/lib/password-rules'
import {
  INVITATION_LINK_DEAD_MESSAGE,
  passwordUpdateErrorMessage,
} from '@/features/auth/lib/invitation'

/**
 * Aceptar una invitación: fijar la contraseña desde el enlace del correo (alta sólo por invitación, docs/DECISIONES.md,
 * 2026-11-06).
 *
 * `kind` le dice a la pantalla qué hacer:
 *   · `password`  — la contraseña no sirve (débil, o no coincide). El enlace SIGUE sin gastar: se validó antes de verificar.
 *   · `link`      — el enlace venció, ya se usó o la invitación se retiró. No hay forma de pedir otro desde acá: se lo pide
 *                   al administrador.
 *   · `session`   — el enlace ya se verificó y hay sesión, pero GoTrue rechazó la contraseña: el formulario pasa a «sólo
 *                   contraseña» (`finishInvitationPassword`), porque el enlace ya no se puede volver a usar.
 *
 * Éxito: `redirect('/dashboard')` (lanza; no devuelve).
 */
export interface AcceptInvitationResult {
  error: string
  kind: 'password' | 'link' | 'session'
}

export async function acceptInvitation(
  tokenHash: string,
  password: string,
  confirmation: string,
): Promise<AcceptInvitationResult> {
  // Antes de verificar: una contraseña débil no tiene que gastar el enlace (sirve una sola vez).
  const problem = validateNewPassword(password, confirmation)
  if (problem) {
    return { error: problem, kind: 'password' }
  }
  if (!tokenHash) {
    return { error: INVITATION_LINK_DEAD_MESSAGE, kind: 'link' }
  }

  const supabase = await createClient()
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: 'invite',
    token_hash: tokenHash,
  })
  if (verifyError) {
    // `otp_expired`: vencido, ya usado o revocado (el trigger de aceptación levanta sin invitación pendiente). Cualquier
    // otro error de verificación también deja el enlace inservible desde acá.
    return { error: INVITATION_LINK_DEAD_MESSAGE, kind: 'link' }
  }

  const { error: updateError } = await supabase.auth.updateUser({ password })
  if (updateError) {
    return {
      error: passwordUpdateErrorMessage(updateError.code),
      kind: 'session',
    }
  }

  redirect('/dashboard')
}

/** El enlace ya se verificó (hay sesión): sólo falta guardar una contraseña que GoTrue acepte. */
export async function finishInvitationPassword(
  password: string,
  confirmation: string,
): Promise<AcceptInvitationResult> {
  const problem = validateNewPassword(password, confirmation)
  if (problem) {
    return { error: problem, kind: 'password' }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: INVITATION_LINK_DEAD_MESSAGE, kind: 'link' }
  }

  const { error } = await supabase.auth.updateUser({ password })
  if (error) {
    return { error: passwordUpdateErrorMessage(error.code), kind: 'session' }
  }

  redirect('/dashboard')
}
