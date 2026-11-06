import {
  linkPageState,
  type LinkPageState,
} from '@/features/auth/lib/invitation'

/**
 * Reglas puras de «¿Olvidaste tu contraseña?» (parte 4b de `auth`, docs/DECISIONES.md, 2026-11-06). Lo que no depende de I/O:
 * los textos, las rutas, el correo normalizado y la espera entre pedidos.
 *
 * Una sola regla manda sobre todos los textos de acá: **lo que ve quien pide el enlace es idéntico exista o no la cuenta**,
 * esté bloqueada o no, tenga o no una invitación pendiente (`RECOVERY_REQUESTED_MESSAGE`).
 */

/** Pedir el enlace (pública). */
export const RECOVERY_REQUEST_PATH = '/auth/recuperar'
/** La contraseña nueva: a donde manda el correo. Tiene que estar en `additional_redirect_urls`. */
export const RECOVERY_RESET_PATH = '/auth/restablecer'

/**
 * La espera entre pedidos, en segundos. Es el `max_frequency` por defecto de Auth alojado (60 s): se respeta sin insistir.
 * La cuenta atrás es lo que se ve; el límite de Auth NO se muestra distinto por correo (sólo las cuentas reales llegan a Auth,
 * así que mostrarlo diría cuáles existen).
 */
export const RECOVERY_COOLDOWN_SECONDS = 60

export const RECOVERY_REQUESTED_MESSAGE =
  'Si el correo está registrado, te enviamos un enlace para elegir una contraseña nueva. Revisa tu bandeja y la carpeta de spam: el enlace vence en 1 hora.'
export const INVALID_EMAIL_MESSAGE = 'Escribe un correo válido.'
export const RECOVERY_LINK_DEAD_MESSAGE =
  'Este enlace ya no sirve: venció o ya se usó. Pide uno nuevo para elegir tu contraseña.'
export const RECOVERY_SEND_FAILED_MESSAGE =
  'No se pudo enviar el correo. Intenta de nuevo en unos minutos.'

/** Espeja `team_invitations_email_format` y `profiles.email` (GoTrue guarda el correo en minúsculas). */
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function isValidEmail(raw: string): boolean {
  return EMAIL_RE.test(normalizeEmail(raw))
}

/** A dónde manda el correo: la página que fija la contraseña nueva. */
export function recoveryRedirectUrl(origin: string): string {
  return `${origin.replace(/\/+$/, '')}${RECOVERY_RESET_PATH}`
}

export function recoveryPageState(
  params: Record<string, string | string[] | undefined>,
): LinkPageState {
  return linkPageState(params, 'recovery')
}

/** La respuesta de `requestPasswordRecovery`: la MISMA para cualquier correo con formato válido. */
export type RecoveryRequestResult =
  { ok: true; retryAfter: number } | { ok: false; error: string }

/** La única respuesta de éxito (un objeto nuevo por llamada, siempre igual). */
export function recoveryRequested(): RecoveryRequestResult {
  return { ok: true, retryAfter: RECOVERY_COOLDOWN_SECONDS }
}

/** La clave de `sessionStorage` donde la pantalla guarda hasta cuándo espera, por correo. */
export function cooldownStorageKey(email: string): string {
  return `ip-recovery-until:${normalizeEmail(email)}`
}

/** Segundos que faltan (entero, ≥ 0) hasta `until` (ms desde epoch). */
export function secondsLeft(until: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((until - now) / 1000))
}
