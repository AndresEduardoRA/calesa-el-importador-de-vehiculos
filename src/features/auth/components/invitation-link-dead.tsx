import { LinkDead } from '@/features/auth/components/link-dead'
import { INVITATION_LINK_DEAD_MESSAGE } from '@/features/auth/lib/invitation'

/**
 * El enlace de la invitación venció, ya se usó o la invitación se retiró. **Sin botón para pedir otro enlace**: quien la
 * recibió se lo pide al administrador (que la reenvía desde Equipo); un botón acá dejaría que cualquiera con un enlace viejo
 * mande correos. (El de restablecer la contraseña sí lo ofrece: `RecoveryLinkDead`.)
 */
export function InvitationLinkDead() {
  return (
    <LinkDead
      testId="invitation-link-dead"
      message={INVITATION_LINK_DEAD_MESSAGE}
      cta={{
        href: '/auth/login',
        label: 'Ir al inicio de sesión',
        primary: false,
      }}
    />
  )
}
