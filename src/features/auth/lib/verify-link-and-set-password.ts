import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { getSessionUser } from '@/lib/supabase/claims'
import { validateNewPassword } from '@/features/auth/lib/password-rules'
import {
  passwordUpdateErrorMessage,
  type LinkType,
} from '@/features/auth/lib/invitation'

/**
 * Lo que comparten aceptar una invitación y restablecer la contraseña: la contraseña llega con un enlace del correo
 * (`token_hash` + `type`) que se verifica AL ENVIAR el formulario, no al abrir la página (un escáner de correo lo gastaría).
 *
 * `kind` le dice a la pantalla qué hacer:
 *   · `password` — la contraseña no sirve (débil, o no coincide). El enlace SIGUE sin gastar: se validó antes de verificar.
 *   · `link`     — el enlace venció, ya se usó (o la invitación se retiró).
 *   · `session`  — el enlace ya se verificó y hay sesión, pero GoTrue rechazó la contraseña (p. ej. `same_password`): el
 *                  formulario pasa a «sólo contraseña» (`setPasswordWithSession`), porque el enlace ya no se puede reusar.
 *
 * Éxito = `null`: la action que llama hace `redirect('/dashboard')`.
 */
export interface PasswordLinkFailure {
  error: string
  kind: 'password' | 'link' | 'session'
}

interface Common {
  password: string
  confirmation: string
  /** Lo que dice la pantalla cuando el enlace no sirve (la invitación y la recuperación lo dicen distinto). */
  linkDeadMessage: string
  /**
   * Cerrar las demás sesiones de la persona tras guardar (`signOut({ scope: 'others' })`; DECISIONES, 2026-11-06). Sí al
   * restablecer; no en la invitación (una cuenta recién aceptada no tiene otras sesiones).
   */
  closeOtherSessions: boolean
}

export async function verifyLinkAndSetPassword(
  opts: Common & { type: LinkType; tokenHash: string },
): Promise<PasswordLinkFailure | null> {
  // Antes de verificar: una contraseña débil no tiene que gastar el enlace (sirve una sola vez).
  const problem = validateNewPassword(opts.password, opts.confirmation)
  if (problem) {
    return { error: problem, kind: 'password' }
  }
  if (!opts.tokenHash) {
    return { error: opts.linkDeadMessage, kind: 'link' }
  }

  const supabase = await createClient()
  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: opts.type,
    token_hash: opts.tokenHash,
  })
  if (verifyError) {
    // `otp_expired`: vencido o ya usado (o, en la invitación, revocada: el trigger de aceptación levanta sin invitación
    // pendiente). Cualquier otro error de verificación también deja el enlace inservible desde acá.
    return { error: opts.linkDeadMessage, kind: 'link' }
  }

  return savePassword(supabase, opts)
}

/** El enlace ya se verificó (hay sesión): sólo falta guardar una contraseña que GoTrue acepte. */
export async function setPasswordWithSession(
  opts: Common,
): Promise<PasswordLinkFailure | null> {
  const problem = validateNewPassword(opts.password, opts.confirmation)
  if (problem) {
    return { error: problem, kind: 'password' }
  }

  const supabase = await createClient()
  const user = await getSessionUser(supabase)
  if (!user) {
    return { error: opts.linkDeadMessage, kind: 'link' }
  }

  return savePassword(supabase, opts)
}

async function savePassword(
  supabase: Awaited<ReturnType<typeof createClient>>,
  opts: Common,
): Promise<PasswordLinkFailure | null> {
  const { error } = await supabase.auth.updateUser({ password: opts.password })
  if (error) {
    return { error: passwordUpdateErrorMessage(error.code), kind: 'session' }
  }
  if (opts.closeOtherSessions) {
    // GoTrue 2.189 ya cierra las demás sesiones al cambiar la contraseña (medido en el stack local); se pide igual, explícito:
    // el criterio es nuestro y no un detalle de esa versión. Si falla, la contraseña ya cambió: se registra y se sigue.
    const { error: signOutError } = await supabase.auth.signOut({
      scope: 'others',
    })
    if (signOutError) {
      console.error(
        'No se pudieron cerrar las otras sesiones tras cambiar la contraseña',
        signOutError.code,
      )
    }
  }
  return null
}
