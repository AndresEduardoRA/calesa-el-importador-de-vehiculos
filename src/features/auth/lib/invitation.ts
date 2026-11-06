import { WEAK_PASSWORD_MESSAGE } from '@/features/auth/lib/password-rules'

/**
 * Reglas puras de la página de aceptar una invitación (alta sólo por invitación, docs/DECISIONES.md, 2026-11-06).
 * Viven acá y no en la action (`'use server'` sólo puede exportar funciones asíncronas) ni en el componente (los comparten la
 * action, la página y los tests).
 */

export const INVITATION_LINK_DEAD_MESSAGE =
  'Este enlace ya no sirve: venció, ya se usó o la invitación fue retirada. Pídele al administrador una nueva.'
export const PASSWORD_NOT_SAVED_MESSAGE =
  'No se pudo guardar la contraseña. Intenta de nuevo.'

type Param = string | string[] | undefined

export type InvitationPageState =
  { usable: true; tokenHash: string } | { usable: false }

/**
 * ¿Se muestra el formulario o «este enlace ya no sirve»? Sólo con un `token_hash` y `type=invite` y sin ningún `error` /
 * `error_code`: Auth redirige acá con `?error_code=otp_expired` cuando el enlace venció.
 */
export function invitationPageState(
  params: Record<string, Param>,
): InvitationPageState {
  const one = (v: Param) => (Array.isArray(v) ? v[0] : v)
  const tokenHash = one(params['token_hash'])
  const type = one(params['type'])
  const failed =
    one(params['error_code']) != null || one(params['error']) != null
  if (!tokenHash || type !== 'invite' || failed) {
    return { usable: false }
  }
  return { usable: true, tokenHash }
}

/** El texto cuando `updateUser({ password })` falla: `weak_password` es la regla de Auth; lo demás, un fallo genérico. */
export function passwordUpdateErrorMessage(
  code: string | null | undefined,
): string {
  return code === 'weak_password'
    ? WEAK_PASSWORD_MESSAGE
    : PASSWORD_NOT_SAVED_MESSAGE
}

/**
 * `/?token_hash=…&type=invite` → la página de la invitación, conservando el token. Si `redirectTo` no estuviera en la lista de
 * Auth, GoTrue cae a la Site URL y el enlace llega a la raíz: acá se lo reenvía en vez de perder el token.
 */
export function invitationRedirectFromRoot(
  params: Record<string, Param>,
): string | null {
  const one = (v: Param) => (Array.isArray(v) ? v[0] : v)
  const tokenHash = one(params['token_hash'])
  if (!tokenHash || one(params['type']) !== 'invite') {
    return null
  }
  return `/auth/invitacion?token_hash=${encodeURIComponent(tokenHash)}&type=invite`
}
