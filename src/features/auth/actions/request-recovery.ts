'use server'

import { headers } from 'next/headers'
import { after } from 'next/server'
import { resolveRequestOrigin } from '@/lib/request-origin'
import { profileExistsByEmail } from '@/features/auth/queries/login-account'
import { sendRecoveryEmail } from '@/features/auth/lib/send-recovery-email'
import {
  INVALID_EMAIL_MESSAGE,
  isValidEmail,
  normalizeEmail,
  recoveryRequested,
  type RecoveryRequestResult,
} from '@/features/auth/lib/recovery'

/**
 * «¿Olvidaste tu contraseña?»: pedir el enlace (parte 4b de `auth`, docs/DECISIONES.md, 2026-11-06).
 *
 * **La respuesta es la misma para cualquier correo con formato válido**: exista o no la cuenta, esté bloqueada, tenga una
 * invitación pendiente o una revocada. No hay forma de distinguirlos desde afuera:
 *
 *   · el correo sólo sale si hay un perfil (`profileExistsByEmail`); sin cuenta no se manda nada;
 *   · el envío corre en `after()`: la respuesta sale igual de rápido haya o no que mandar (sin oráculo por tiempo);
 *   · **todo** error de Auth —incluido el límite de correos— se registra y se traga. Mostrarlo distinto por correo diría cuáles
 *     existen, porque sólo esas llegan a Auth. La espera visible es la cuenta atrás del botón (`RECOVERY_COOLDOWN_SECONDS`).
 *
 * Lo único que cambia la respuesta es el FORMATO del correo (no depende de la cuenta).
 */
export async function requestPasswordRecovery(
  email: string,
): Promise<RecoveryRequestResult> {
  const normalized = normalizeEmail(email)
  if (!isValidEmail(normalized)) {
    return { ok: false, error: INVALID_EMAIL_MESSAGE }
  }

  const h = await headers()
  const origin = resolveRequestOrigin({
    origin: h.get('origin'),
    host: h.get('host'),
    forwardedHost: h.get('x-forwarded-host'),
    forwardedProto: h.get('x-forwarded-proto'),
  })

  // La búsqueda corre para TODOS los correos (misma consulta por índice): lo que cambia es sólo si después se envía.
  const exists = await profileExistsByEmail(normalized)
  if (exists === true && origin) {
    after(async () => {
      const failure = await sendRecoveryEmail(normalized, origin)
      if (failure) {
        console.error('El correo de recuperación no salió', {
          code: failure.code,
        })
      }
    })
  } else if (exists === true) {
    console.error(
      'No se pudo determinar la dirección del panel para el enlace de recuperación',
    )
  }

  return recoveryRequested()
}
