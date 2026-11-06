'use server'

import { redirect } from 'next/navigation'
import { INVITATION_LINK_DEAD_MESSAGE } from '@/features/auth/lib/invitation'
import {
  setPasswordWithSession,
  verifyLinkAndSetPassword,
  type PasswordLinkFailure,
} from '@/features/auth/lib/verify-link-and-set-password'

/**
 * Aceptar una invitación: fijar la contraseña desde el enlace del correo (alta sólo por invitación, docs/DECISIONES.md,
 * 2026-11-06). El camino es el mismo que el de restablecer la contraseña (`verifyLinkAndSetPassword`): validar, verificar el
 * enlace, guardar.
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
export type AcceptInvitationResult = PasswordLinkFailure

export async function acceptInvitation(
  tokenHash: string,
  password: string,
  confirmation: string,
): Promise<AcceptInvitationResult> {
  const failure = await verifyLinkAndSetPassword({
    type: 'invite',
    tokenHash,
    password,
    confirmation,
    linkDeadMessage: INVITATION_LINK_DEAD_MESSAGE,
    // Una cuenta recién aceptada no tiene otras sesiones.
    closeOtherSessions: false,
  })
  if (failure) {
    return failure
  }
  redirect('/dashboard')
}

/** El enlace ya se verificó (hay sesión): sólo falta guardar una contraseña que GoTrue acepte. */
export async function finishInvitationPassword(
  password: string,
  confirmation: string,
): Promise<AcceptInvitationResult> {
  const failure = await setPasswordWithSession({
    password,
    confirmation,
    linkDeadMessage: INVITATION_LINK_DEAD_MESSAGE,
    closeOtherSessions: false,
  })
  if (failure) {
    return failure
  }
  redirect('/dashboard')
}
