import { RATE_LIMITED_MESSAGE } from '@/features/auth/lib/login-errors'
import { RECOVERY_SEND_FAILED_MESSAGE } from '@/features/auth/lib/recovery'

/**
 * Los textos de «Contraseña» en /perfil (parte 4b de `auth`, docs/DECISIONES.md, 2026-11-06). Puros: los comparten la action, la
 * tarjeta y los tests.
 */

export const CURRENT_PASSWORD_REQUIRED_MESSAGE = 'Escribe tu contraseña actual.'

/**
 * Contraseña actual mala. Quien entra sólo con Google (o aceptó una invitación sin guardar contraseña) no tiene una: recibe el
 * mismo mensaje y la salida —el enlace por correo— sin que la pantalla tenga que saber qué cuentas tienen contraseña.
 */
export const CURRENT_PASSWORD_WRONG_MESSAGE =
  'La contraseña actual no es correcta. Si entras con Google y nunca creaste una, o no la recuerdas, pide un enlace por correo.'
export const CURRENT_PASSWORD_CHECK_FAILED_MESSAGE =
  'No se pudo comprobar tu contraseña actual. Intenta de nuevo.'

export const OTHER_SESSIONS_WARNING =
  'La contraseña cambió, pero no se pudieron cerrar tus sesiones en otros dispositivos. Ciérralas a mano si no los reconoces.'

/** El texto cuando falla la comprobación de la contraseña actual (`signInWithPassword` descartable). */
export function currentPasswordErrorMessage(
  code: string | null | undefined,
): string {
  switch (code) {
    case 'invalid_credentials':
    case 'user_not_found':
      return CURRENT_PASSWORD_WRONG_MESSAGE
    case 'over_request_rate_limit':
      return RATE_LIMITED_MESSAGE
    default:
      return CURRENT_PASSWORD_CHECK_FAILED_MESSAGE
  }
}

/**
 * El texto cuando falla mandar el enlace a MI correo. Acá sí se dice el límite: quien pregunta ya está autenticado y el correo
 * es el suyo, así que no revela nada de otras cuentas (a diferencia de la pantalla pública del login).
 */
export function sendLinkErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'over_email_send_rate_limit':
      return 'Ya te enviamos un enlace hace un momento. Espera un minuto para pedir otro.'
    case 'over_request_rate_limit':
      return RATE_LIMITED_MESSAGE
    default:
      return RECOVERY_SEND_FAILED_MESSAGE
  }
}

export function linkSentMessage(email: string): string {
  return `Te enviamos un enlace a ${email}. Revisa tu bandeja y la carpeta de spam: vence en 1 hora.`
}
