'use client'

import {
  finishPasswordReset,
  resetPassword,
} from '@/features/auth/actions/reset-password'
import { RecoveryLinkDead } from './recovery-link-dead'
import { SetPasswordForm } from './set-password-form'

/**
 * El formulario de restablecer la contraseña: «Nueva contraseña» y «Repítela». Como en la invitación, el enlace NO se verifica
 * al abrir la página sino al enviar (`resetPassword`); una contraseña débil o que no coincide no lo gasta. Si GoTrue rechaza la
 * contraseña con el enlace ya verificado (p. ej. igual a la actual), sigue en modo «sólo contraseña» (`finishPasswordReset`).
 */
export function ResetPasswordForm({ tokenHash }: { tokenHash: string }) {
  return (
    <SetPasswordForm
      idPrefix="reset"
      passwordLabel="Nueva contraseña"
      intro="Elige la contraseña nueva con la que vas a entrar al panel. Al guardarla se cierran tus sesiones abiertas en otros dispositivos."
      introVerified="Tu enlace ya se usó. Elige otra contraseña para terminar."
      submitLabel="Guardar contraseña y entrar"
      submit={(password, confirmation, verified) =>
        verified
          ? finishPasswordReset(password, confirmation)
          : resetPassword(tokenHash, password, confirmation)
      }
      linkDeadView={<RecoveryLinkDead />}
    />
  )
}
