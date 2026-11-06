import 'server-only'

import { createEphemeralClient } from '@/lib/supabase/ephemeral'
import { recoveryRedirectUrl } from '@/features/auth/lib/recovery'

/**
 * Manda el correo de recuperación (`resetPasswordForEmail`) con un cliente sin sesión ni cookies: no toca la sesión de nadie y
 * no deja un code-verifier. El enlace del correo (plantilla `recovery`) lleva `token_hash` y se verifica con `verifyOtp` en
 * `/auth/restablecer`, desde cualquier navegador.
 *
 * Devuelve el `code` del error de Auth, o `null` si salió bien. No lanza: quien llama decide qué hace con el fallo (la pantalla
 * pública lo traga —sería un oráculo de qué cuentas existen—; /perfil, que está autenticado, lo dice).
 */
export async function sendRecoveryEmail(
  email: string,
  origin: string,
): Promise<{ code: string | null } | null> {
  try {
    const { error } = await createEphemeralClient().auth.resetPasswordForEmail(
      email,
      { redirectTo: recoveryRedirectUrl(origin) },
    )
    return error ? { code: error.code ?? null } : null
  } catch (e) {
    console.error('Fallo inesperado al mandar el correo de recuperación', e)
    return { code: 'unexpected_failure' }
  }
}
