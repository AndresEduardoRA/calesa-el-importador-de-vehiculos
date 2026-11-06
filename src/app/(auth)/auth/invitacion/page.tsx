import type { Metadata } from 'next'
import { AcceptInvitationForm } from '@/features/auth/components/accept-invitation-form'
import { AuthCardShell } from '@/features/auth/components/auth-card-shell'
import { InvitationLinkDead } from '@/features/auth/components/invitation-link-dead'
import { invitationPageState } from '@/features/auth/lib/invitation'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Aceptar invitación — Importadora',
  robots: { index: false, follow: false, nocache: true },
  // El token_hash va en la URL: que no salga en el Referer de nada que se abra desde acá.
  referrer: 'no-referrer',
}

/**
 * Destino del enlace del correo de invitación (`{{ .RedirectTo }}?token_hash=…&type=invite`).
 *
 * La página NO verifica el token al abrirse: un escáner de correo que abre los enlaces lo gastaría. Sólo muestra el formulario;
 * se verifica al enviarlo (`acceptInvitation`). Sin `token_hash`, o con `error_code` (Auth redirige acá con `?error_code=…`
 * cuando el enlace venció), muestra «este enlace ya no sirve», sin forma de pedir otro.
 */
export default async function InvitationPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const state = invitationPageState(await searchParams)

  return (
    <AuthCardShell kicker="Invitación" title="Bienvenido al panel">
      {state.usable ? (
        <AcceptInvitationForm tokenHash={state.tokenHash} />
      ) : (
        <InvitationLinkDead />
      )}
    </AuthCardShell>
  )
}
