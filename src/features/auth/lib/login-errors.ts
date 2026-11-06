/**
 * Los mensajes del login y del callback de OAuth (alta sólo por invitación, docs/DECISIONES.md, 2026-11-06).
 *
 * Con `enable_signup = false`, entrar con Google con un correo que nadie invitó termina en `signup_disabled`: GoTrue redirige
 * al `redirectTo` con `?error=access_denied&error_code=signup_disabled`. El callback lo traduce a `/auth/login?error=no-invitado`
 * y el login lo muestra. Nada se crea.
 */

export type LoginErrorParam = 'no-invitado' | 'auth'

export const NO_INVITADO_MESSAGE =
  'Ese correo no tiene acceso al panel. El acceso es sólo por invitación: pídele una al administrador.'
export const AUTH_FAILED_MESSAGE =
  'No se pudo iniciar sesión. Intenta de nuevo.'
/**
 * Un `signInWithPassword` fallido: contraseña mala, correo inexistente o una cuenta que nunca tuvo contraseña (sólo Google, o un
 * invitado que cerró la pestaña antes de guardarla) dan EL MISMO texto, así que no dice si la cuenta existe. La sugerencia de
 * «¿Olvidaste tu contraseña?» es para todos (la 4b: recuperar crea una contraseña también a quien nunca la tuvo).
 */
export const INVALID_CREDENTIALS_MESSAGE =
  'Correo o contraseña incorrectos. Si no recuerdas tu contraseña, o hasta ahora sólo entrabas con Google, usa «¿Olvidaste tu contraseña?».'
export const RATE_LIMITED_MESSAGE =
  'Demasiados intentos. Espera unos minutos y vuelve a probar.'

/** El mensaje de `?error=` del login, o `null` si no hay (o no es uno nuestro). */
export function loginErrorMessage(param: string | null): string | null {
  switch (param) {
    case 'no-invitado':
      return NO_INVITADO_MESSAGE
    case 'auth':
      return AUTH_FAILED_MESSAGE
    default:
      return null
  }
}

interface CallbackFailure {
  error?: string | null | undefined
  error_code?: string | null | undefined
  error_description?: string | null | undefined
}

/**
 * Por qué falló el callback: ¿cuenta no invitada o un fallo cualquiera? Reconoce `signup_disabled` (alta cerrada en Auth) y
 * el rechazo de la segunda pared (`alta_solo_por_invitacion`, que GoTrue muestra como «Database error saving new user»).
 */
export function callbackFailureParam(f: CallbackFailure): LoginErrorParam {
  if (f.error_code === 'signup_disabled') {
    return 'no-invitado'
  }
  const text = `${f.error_description ?? ''}`
  if (/alta_solo_por_invitacion|database error saving new user/i.test(text)) {
    return 'no-invitado'
  }
  return 'auth'
}

/** El texto del error de `signInWithPassword`, en español y sin revelar si el correo existe. */
export function signInErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'invalid_credentials':
    case 'email_not_confirmed':
    case 'user_not_found':
      return INVALID_CREDENTIALS_MESSAGE
    case 'over_request_rate_limit':
      return RATE_LIMITED_MESSAGE
    default:
      return AUTH_FAILED_MESSAGE
  }
}
