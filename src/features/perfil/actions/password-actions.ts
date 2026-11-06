'use server'

import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createEphemeralClient } from '@/lib/supabase/ephemeral'
import { resolveRequestOrigin } from '@/lib/request-origin'
import { getCurrentProfile } from '@/features/auth/lib/auth'
import {
  SAME_PASSWORD_MESSAGE,
  passwordUpdateErrorMessage,
} from '@/features/auth/lib/invitation'
import { validateNewPassword } from '@/features/auth/lib/password-rules'
import { sendRecoveryEmail } from '@/features/auth/lib/send-recovery-email'
import {
  CURRENT_PASSWORD_REQUIRED_MESSAGE,
  OTHER_SESSIONS_WARNING,
  currentPasswordErrorMessage,
  sendLinkErrorMessage,
} from '@/features/perfil/lib/password'

/**
 * Cambiar la contraseña desde /perfil (parte 4b de `auth`, docs/DECISIONES.md, 2026-11-06).
 *
 * Sin `revalidatePath` ni `router.refresh()`: la pantalla no muestra nada que cambie.
 */
export interface PasswordActionResult {
  ok?: boolean
  error?: string
  /** Se hizo, pero queda algo a mano. */
  warning?: string
}

const NOT_AUTHENTICATED = 'No autenticado'

/**
 * Cambiar la contraseña pidiendo la actual.
 *
 * El orden es lo que importa:
 *   1. perfil: sin sesión o **bloqueado** → rechazado (`updateUser` pega a GoTrue, la RLS no lo frena);
 *   2. la contraseña nueva se valida y se compara con la actual ANTES de tocar Auth;
 *   3. la actual se comprueba con un `signInWithPassword` en un cliente **sin sesión** (`createEphemeralClient`): con el cliente
 *      de la request, esa llamada reemplazaría las cookies de la sesión real. La sesión que crea se cierra enseguida;
 *   4. `updateUser({ password })` con la sesión real;
 *   5. `signOut({ scope: 'others' })`: las demás sesiones se cierran y ésta queda. Si eso falla, la contraseña ya cambió: se avisa.
 *
 * No se usa `secure_password_change` / `reauthenticate()` (un código por correo en cada cambio, otra plantilla y otro ajuste en
 * el panel de producción): pedir la actual es lo que la gente espera y no depende de la configuración alojada.
 */
export async function changePassword(
  current: string,
  next: string,
  confirmation: string,
): Promise<PasswordActionResult> {
  const profile = await getCurrentProfile()
  if (!profile || profile.is_blocked) {
    return { error: NOT_AUTHENTICATED }
  }

  const problem = validateNewPassword(next, confirmation)
  if (problem) {
    return { error: problem }
  }
  if (!current) {
    return { error: CURRENT_PASSWORD_REQUIRED_MESSAGE }
  }
  if (next === current) {
    return { error: SAME_PASSWORD_MESSAGE }
  }

  const probe = createEphemeralClient()
  const { error: signInError } = await probe.auth.signInWithPassword({
    email: profile.email,
    password: current,
  })
  if (signInError) {
    return { error: currentPasswordErrorMessage(signInError.code) }
  }
  // La comprobación abrió una sesión de Auth que nadie va a usar: se cierra (sólo ésa, `local`).
  const { error: probeSignOutError } = await probe.auth.signOut({
    scope: 'local',
  })
  if (probeSignOutError) {
    console.error(
      'No se pudo cerrar la sesión de comprobación de la contraseña actual',
      probeSignOutError.code,
    )
  }

  const supabase = await createClient()
  const { error: updateError } = await supabase.auth.updateUser({
    password: next,
  })
  if (updateError) {
    return { error: passwordUpdateErrorMessage(updateError.code) }
  }

  const { error: othersError } = await supabase.auth.signOut({
    scope: 'others',
  })
  if (othersError) {
    console.error(
      'No se pudieron cerrar las otras sesiones tras cambiar la contraseña',
      othersError.code,
    )
    return { ok: true, warning: OTHER_SESSIONS_WARNING }
  }
  return { ok: true }
}

/**
 * Mandar el enlace de «elige una contraseña nueva» a MI correo: la salida para quien entra sólo con Google (o aceptó la
 * invitación sin guardar contraseña) y para quien no recuerda la actual. Usa el correo de la sesión —nunca uno que llegue del
 * cliente— y, como quien pide ya está autenticado, dice los errores tal cual (el límite incluido). Abre el mismo
 * `/auth/restablecer` que «¿Olvidaste tu contraseña?».
 */
export async function sendMyPasswordLink(): Promise<PasswordActionResult> {
  const profile = await getCurrentProfile()
  if (!profile || profile.is_blocked) {
    return { error: NOT_AUTHENTICATED }
  }

  const h = await headers()
  const origin = resolveRequestOrigin({
    origin: h.get('origin'),
    host: h.get('host'),
    forwardedHost: h.get('x-forwarded-host'),
    forwardedProto: h.get('x-forwarded-proto'),
  })
  if (!origin) {
    return {
      error: 'No se pudo determinar la dirección del panel para el enlace.',
    }
  }

  const failure = await sendRecoveryEmail(profile.email, origin)
  if (failure) {
    return { error: sendLinkErrorMessage(failure.code) }
  }
  return { ok: true }
}
