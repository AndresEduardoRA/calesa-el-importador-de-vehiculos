'use client'

import {
  acceptInvitation,
  finishInvitationPassword,
} from '@/features/auth/actions/accept-invitation'
import { InvitationLinkDead } from './invitation-link-dead'
import { SetPasswordForm } from './set-password-form'

/**
 * El formulario de la invitación: «Elige tu contraseña» y «Repítela». El enlace NO se verifica al abrir la página (un escáner
 * de correo que abre los enlaces gastaría el token): se verifica al enviar, en `acceptInvitation`.
 *
 * Si el enlace ya se verificó pero GoTrue rechazó la contraseña, queda con sesión y el formulario sigue en modo «sólo
 * contraseña» (`finishInvitationPassword`): el enlace no se puede volver a usar. La máquina de estados es la de
 * `SetPasswordForm`, que comparte con restablecer la contraseña.
 */
export function AcceptInvitationForm({ tokenHash }: { tokenHash: string }) {
  return (
    <SetPasswordForm
      idPrefix="invitation"
      passwordLabel="Elige tu contraseña"
      intro="Elige la contraseña con la que vas a entrar al panel. Después también podrás entrar con Google usando este mismo correo."
      introVerified="Tu invitación ya está aceptada. Elige una contraseña para terminar."
      submitLabel="Guardar contraseña y entrar"
      submit={(password, confirmation, verified) =>
        verified
          ? finishInvitationPassword(password, confirmation)
          : acceptInvitation(tokenHash, password, confirmation)
      }
      linkDeadView={<InvitationLinkDead />}
    />
  )
}
