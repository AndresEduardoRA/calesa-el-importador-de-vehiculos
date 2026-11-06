import type { Metadata } from 'next'
import { Logo } from '@/components/ui/logo'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { AcceptInvitationForm } from '@/features/auth/components/accept-invitation-form'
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
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-6 py-16">
      <div className="absolute right-4 top-4 z-20">
        <ThemeToggle />
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>

        <div className="overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface) shadow-2xl">
          <div className="border-b border-(--color-line) bg-(--color-surface-2) px-8 py-5">
            <p className="kicker">Invitación</p>
            <h1 className="mt-1 text-xl font-bold">Bienvenido al panel</h1>
          </div>
          <div className="px-8 py-7">
            {state.usable ? (
              <AcceptInvitationForm tokenHash={state.tokenHash} />
            ) : (
              <InvitationLinkDead />
            )}
          </div>
        </div>
      </div>
    </main>
  )
}
