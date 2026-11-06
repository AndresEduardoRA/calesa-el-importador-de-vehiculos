import type { Metadata } from 'next'
import { AuthCardShell } from '@/features/auth/components/auth-card-shell'
import { RecoverPasswordForm } from '@/features/auth/components/recover-password-form'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = {
  title: 'Recuperar contraseña — Importadora',
  robots: { index: false, follow: false, nocache: true },
}

/** Un `?email=` largo o repetido no pinta nada raro: se toma el primero y se acota al largo máximo de un correo. */
function initialEmailFrom(raw: string | string[] | undefined): string {
  const value = Array.isArray(raw) ? raw[0] : raw
  return (value ?? '').slice(0, 254)
}

/**
 * «¿Olvidaste tu contraseña?»: pide el correo y manda el enlace (`requestPasswordRecovery`). El login manda acá con
 * `?email=` si la persona ya lo había escrito. Pública: está en `PUBLIC_PATHS`.
 */
export default async function RecoverPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { email } = await searchParams

  return (
    <AuthCardShell kicker="Recuperar acceso" title="¿Olvidaste tu contraseña?">
      <RecoverPasswordForm initialEmail={initialEmailFrom(email)} />
    </AuthCardShell>
  )
}
