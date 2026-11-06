'use client'

import { useState, useSyncExternalStore } from 'react'
import { AlertCircle, Loader2, Lock } from 'lucide-react'
import {
  acceptInvitation,
  finishInvitationPassword,
} from '@/features/auth/actions/accept-invitation'
import { MIN_PASSWORD_LENGTH } from '@/features/auth/lib/password-rules'
import { InvitationLinkDead } from './invitation-link-dead'

/**
 * El formulario de la invitación: «Elige tu contraseña» y «Repítela». El enlace NO se verifica al abrir la página (un escáner
 * de correo que abre los enlaces gastaría el token): se verifica al enviar, en `acceptInvitation`.
 *
 * Si el enlace ya se verificó pero GoTrue rechazó la contraseña, queda con sesión y el formulario sigue en modo «sólo
 * contraseña» (`finishInvitationPassword`): el enlace no se puede volver a usar.
 */
export function AcceptInvitationForm({ tokenHash }: { tokenHash: string }) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [linkDead, setLinkDead] = useState(false)
  const [verified, setVerified] = useState(false)
  // Igual que el login: el botón espera a que React esté hidratado, para que un clic antes no recargue la página con un GET.
  // `false` en el servidor y en la hidratación, `true` ya montado.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  )

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const res = verified
      ? await finishInvitationPassword(password, confirmation)
      : await acceptInvitation(tokenHash, password, confirmation)
    // Éxito = `redirect()`: la action no devuelve. Si llegamos acá, hubo un error.
    setLoading(false)
    if (res.kind === 'link') {
      setLinkDead(true)
      return
    }
    if (res.kind === 'session') {
      setVerified(true)
    }
    setError(res.error)
  }

  if (linkDead) {
    return <InvitationLinkDead />
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-(--color-ink-soft)">
        {verified
          ? 'Tu invitación ya está aceptada. Elige una contraseña para terminar.'
          : 'Elige la contraseña con la que vas a entrar al panel. Después también podrás entrar con Google usando este mismo correo.'}
      </p>

      <div className="space-y-1">
        <label className="label" htmlFor="invitation-password">
          Elige tu contraseña
        </label>
        <div className="relative">
          <Lock
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            id="invitation-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input pl-9"
            autoComplete="new-password"
            placeholder="••••••••"
            required
          />
        </div>
        <p className="text-xs text-(--color-ink-faint)">
          Al menos {MIN_PASSWORD_LENGTH} caracteres, con letras y números.
        </p>
      </div>

      <div className="space-y-1">
        <label className="label" htmlFor="invitation-confirmation">
          Repítela
        </label>
        <div className="relative">
          <Lock
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            id="invitation-confirmation"
            type="password"
            value={confirmation}
            onChange={(e) => setConfirmation(e.target.value)}
            className="input pl-9"
            autoComplete="new-password"
            placeholder="••••••••"
            required
          />
        </div>
      </div>

      {error && (
        <div
          role="alert"
          data-testid="password-error"
          className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust-ink)"
        >
          <AlertCircle size={15} className="mt-0.5 shrink-0" />
          {error}
        </div>
      )}

      <button
        type="submit"
        disabled={loading || !mounted}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-600 disabled:opacity-60"
      >
        {loading && <Loader2 size={16} className="animate-spin" />}
        Guardar contraseña y entrar
      </button>
    </form>
  )
}
