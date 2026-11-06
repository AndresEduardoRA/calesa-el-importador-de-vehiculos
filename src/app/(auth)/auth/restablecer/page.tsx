import type { Metadata } from 'next'
import { AuthCardShell } from '@/features/auth/components/auth-card-shell'
import { RecoveryLinkDead } from '@/features/auth/components/recovery-link-dead'
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form'
import { recoveryPageState } from '@/features/auth/lib/recovery'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Nueva contraseña — Importadora',
  robots: { index: false, follow: false, nocache: true },
  // El token_hash va en la URL: que no salga en el Referer de nada que se abra desde acá.
  referrer: 'no-referrer',
}

/**
 * Destino del enlace del correo de «¿Olvidaste tu contraseña?» (`{{ .RedirectTo }}?token_hash=…&type=recovery`).
 *
 * Igual que la invitación: la página NO verifica el token al abrirse (un escáner de correo lo gastaría); sólo muestra el
 * formulario y se verifica al enviarlo (`resetPassword`). Sin `token_hash`, o con `error_code` (Auth redirige acá con
 * `?error_code=otp_expired` cuando el enlace venció), muestra «este enlace ya no sirve» con el botón para pedir otro.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const state = recoveryPageState(await searchParams)

  return (
    <AuthCardShell kicker="Recuperar acceso" title="Elige tu contraseña nueva">
      {state.usable ? (
        <ResetPasswordForm tokenHash={state.tokenHash} />
      ) : (
        <RecoveryLinkDead />
      )}
    </AuthCardShell>
  )
}
