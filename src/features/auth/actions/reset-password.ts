'use server'

import { redirect } from 'next/navigation'
import { RECOVERY_LINK_DEAD_MESSAGE } from '@/features/auth/lib/recovery'
import {
  setPasswordWithSession,
  verifyLinkAndSetPassword,
  type PasswordLinkFailure,
} from '@/features/auth/lib/verify-link-and-set-password'

/**
 * Restablecer la contraseña desde el enlace del correo de «¿Olvidaste tu contraseña?» (parte 4b de `auth`, docs/DECISIONES.md,
 * 2026-11-06). Mismo camino y mismos `kind` que aceptar una invitación (ver `accept-invitation.ts`), con dos diferencias:
 *
 *   · el enlace muerto SÍ ofrece pedir otro (la pantalla manda a `/auth/recuperar`): quien lo recibió es dueño de su correo y
 *     el pedido no revela nada;
 *   · al guardar se cierran las demás sesiones de la persona (`signOut({ scope: 'others' })`): quien olvidó su contraseña puede
 *     tenerla comprometida. La sesión de ahora queda.
 *
 * Un bloqueado también restablece: no hay ban en Auth, entra y `requireProfile()` lo manda a `/bloqueado`.
 *
 * Éxito: `redirect('/dashboard')` (lanza; no devuelve).
 */
export type ResetPasswordResult = PasswordLinkFailure

export async function resetPassword(
  tokenHash: string,
  password: string,
  confirmation: string,
): Promise<ResetPasswordResult> {
  const failure = await verifyLinkAndSetPassword({
    type: 'recovery',
    tokenHash,
    password,
    confirmation,
    linkDeadMessage: RECOVERY_LINK_DEAD_MESSAGE,
    closeOtherSessions: true,
  })
  if (failure) {
    return failure
  }
  redirect('/dashboard')
}

/** El enlace ya se verificó (hay sesión): sólo falta guardar una contraseña que GoTrue acepte (p. ej. distinta de la actual). */
export async function finishPasswordReset(
  password: string,
  confirmation: string,
): Promise<ResetPasswordResult> {
  const failure = await setPasswordWithSession({
    password,
    confirmation,
    linkDeadMessage: RECOVERY_LINK_DEAD_MESSAGE,
    closeOtherSessions: true,
  })
  if (failure) {
    return failure
  }
  redirect('/dashboard')
}
