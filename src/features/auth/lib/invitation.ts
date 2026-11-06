import { WEAK_PASSWORD_MESSAGE } from '@/features/auth/lib/password-rules'

/**
 * Reglas puras de las pantallas que se abren desde un enlace del correo: aceptar una invitación (alta sólo por invitación,
 * docs/DECISIONES.md, 2026-11-06) y restablecer la contraseña (la 4b, `lib/recovery.ts`). Las dos usan el mismo patrón:
 * `{{ .RedirectTo }}?token_hash=…&type=…`, sin verificar al abrir.
 * Viven acá y no en la action (`'use server'` sólo puede exportar funciones asíncronas) ni en el componente (los comparten la
 * action, la página y los tests).
 */

export const INVITATION_LINK_DEAD_MESSAGE =
  'Este enlace ya no sirve: venció, ya se usó o la invitación fue retirada. Pídele al administrador una nueva.'
export const PASSWORD_NOT_SAVED_MESSAGE =
  'No se pudo guardar la contraseña. Intenta de nuevo.'
export const SAME_PASSWORD_MESSAGE =
  'La contraseña nueva debe ser distinta de la actual.'

type Param = string | string[] | undefined

/** El `type` del enlace del correo que cada pantalla acepta. */
export type LinkType = 'invite' | 'recovery'

export type LinkPageState =
  { usable: true; tokenHash: string } | { usable: false }
export type InvitationPageState = LinkPageState

const one = (v: Param) => (Array.isArray(v) ? v[0] : v)

/**
 * ¿Se muestra el formulario o «este enlace ya no sirve»? Sólo con un `token_hash`, el `type` que esa pantalla espera y sin
 * ningún `error` / `error_code`: Auth redirige acá con `?error_code=otp_expired` cuando el enlace venció.
 */
export function linkPageState(
  params: Record<string, Param>,
  type: LinkType,
): LinkPageState {
  const tokenHash = one(params['token_hash'])
  const failed =
    one(params['error_code']) != null || one(params['error']) != null
  if (!tokenHash || one(params['type']) !== type || failed) {
    return { usable: false }
  }
  return { usable: true, tokenHash }
}

export function invitationPageState(
  params: Record<string, Param>,
): InvitationPageState {
  return linkPageState(params, 'invite')
}

/**
 * El texto cuando `updateUser({ password })` falla: `weak_password` es la regla de Auth y `same_password` la contraseña
 * repetida (restablecer, cambiar); lo demás, un fallo genérico.
 */
export function passwordUpdateErrorMessage(
  code: string | null | undefined,
): string {
  switch (code) {
    case 'weak_password':
      return WEAK_PASSWORD_MESSAGE
    case 'same_password':
      return SAME_PASSWORD_MESSAGE
    default:
      return PASSWORD_NOT_SAVED_MESSAGE
  }
}

/** La pantalla de cada tipo de enlace. */
export const LINK_PAGE_PATH: Record<LinkType, string> = {
  invite: '/auth/invitacion',
  recovery: '/auth/restablecer',
}

/**
 * `/?token_hash=…&type=invite|recovery` → la página de ese enlace, conservando el token. Si `redirectTo` no estuviera en la
 * lista de Auth, GoTrue cae a la Site URL y el enlace llega a la raíz: acá se lo reenvía en vez de perder el token.
 */
export function authLinkRedirectFromRoot(
  params: Record<string, Param>,
): string | null {
  const tokenHash = one(params['token_hash'])
  const type = one(params['type'])
  if (!tokenHash || (type !== 'invite' && type !== 'recovery')) {
    return null
  }
  return `${LINK_PAGE_PATH[type]}?token_hash=${encodeURIComponent(tokenHash)}&type=${type}`
}
