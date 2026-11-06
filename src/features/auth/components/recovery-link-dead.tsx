import { LinkDead } from '@/features/auth/components/link-dead'
import {
  RECOVERY_LINK_DEAD_MESSAGE,
  RECOVERY_REQUEST_PATH,
} from '@/features/auth/lib/recovery'

/**
 * El enlace de restablecer la contraseña venció o ya se usó. A diferencia de la invitación, **ofrece pedir otro**: quien pide
 * la recuperación es dueño de su correo, y el pedido responde lo mismo exista o no la cuenta (no revela nada).
 */
export function RecoveryLinkDead() {
  return (
    <LinkDead
      testId="recovery-link-dead"
      message={RECOVERY_LINK_DEAD_MESSAGE}
      cta={{
        href: RECOVERY_REQUEST_PATH,
        label: 'Pedir otro enlace',
        primary: true,
      }}
    />
  )
}
