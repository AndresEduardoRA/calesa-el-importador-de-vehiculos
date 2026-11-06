import { MailX } from 'lucide-react'
import { INVITATION_LINK_DEAD_MESSAGE } from '@/features/auth/lib/invitation'

/**
 * El enlace de la invitación venció, ya se usó o la invitación se retiró. **Sin botón para pedir otro enlace**: quien la
 * recibió se lo pide al administrador (que la reenvía desde Equipo); un botón acá dejaría que cualquiera con un enlace viejo
 * mande correos.
 */
export function InvitationLinkDead() {
  return (
    <div className="space-y-4 text-center" data-testid="invitation-link-dead">
      <MailX className="mx-auto text-(--color-rust-ink)" size={36} />
      <h2 className="text-lg font-bold">Este enlace ya no sirve</h2>
      <p className="text-sm text-(--color-ink-soft)">
        {INVITATION_LINK_DEAD_MESSAGE}
      </p>
      <a href="/auth/login" className="btn btn-ghost btn-sm">
        Ir al inicio de sesión
      </a>
    </div>
  )
}
