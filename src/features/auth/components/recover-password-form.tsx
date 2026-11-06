'use client'

import { useState } from 'react'
import Link from 'next/link'
import { CheckCircle2, Mail } from 'lucide-react'
import { requestPasswordRecovery } from '@/features/auth/actions/request-recovery'
import {
  AuthSubmitButton,
  PasswordError,
} from '@/features/auth/components/password-fields'
import { useCooldown } from '@/features/auth/hooks/use-cooldown'
import { useMounted } from '@/features/auth/hooks/use-mounted'
import {
  RECOVERY_REQUESTED_MESSAGE,
  cooldownStorageKey,
  normalizeEmail,
} from '@/features/auth/lib/recovery'

/**
 * «¿Olvidaste tu contraseña?»: pide el correo y manda el enlace. Lo que dice la pantalla es lo mismo para cualquier correo con
 * formato válido (`RECOVERY_REQUESTED_MESSAGE`): no revela si la cuenta existe.
 *
 * Los pedidos repetidos esperan con una cuenta atrás en el botón (`useCooldown`), que sobrevive a recargar la pestaña. Esa espera
 * es igual para todos los correos, a propósito: el límite de correos de Auth sólo lo alcanzan las cuentas reales, y mostrarlo
 * distinto diría cuáles son.
 */
export function RecoverPasswordForm({
  initialEmail,
}: {
  initialEmail: string
}) {
  const [email, setEmail] = useState(initialEmail)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const mounted = useMounted()
  const normalized = normalizeEmail(email)
  const { left, start } = useCooldown(cooldownStorageKey(normalized))

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (left > 0) {
      return
    }
    setLoading(true)
    setError(null)
    const res = await requestPasswordRecovery(email)
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    setSentTo(normalized)
    start(res.retryAfter)
  }

  // Se muestra la confirmación si se acaba de pedir, o si esta pestaña ya había pedido y sigue la espera (tras recargar).
  const requested = sentTo === normalized || left > 0

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-(--color-ink-soft)">
        Escribe el correo con el que entras al panel y te enviamos un enlace
        para elegir una contraseña nueva.
      </p>

      <div className="space-y-1">
        <label className="label" htmlFor="recovery-email">
          Correo electrónico
        </label>
        <div className="relative">
          <Mail
            size={15}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            id="recovery-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              setError(null)
            }}
            className="input pl-9"
            placeholder="tu@correo.com"
            autoComplete="email"
            required
          />
        </div>
      </div>

      <PasswordError error={error} testId="recovery-error" />

      {requested && (
        <div
          role="status"
          data-testid="recovery-requested"
          className="flex items-start gap-2.5 rounded-2xl border border-(--color-pine) bg-(--color-pine-soft) px-4 py-3 text-sm text-(--color-pine-ink)"
        >
          <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
          {RECOVERY_REQUESTED_MESSAGE}
        </div>
      )}

      <AuthSubmitButton loading={loading} disabled={!mounted || left > 0}>
        {left > 0
          ? `Podrás pedir otro en ${left} s`
          : requested
            ? 'Enviar otro enlace'
            : 'Enviar enlace'}
      </AuthSubmitButton>

      <p className="text-center text-sm">
        <Link
          href="/auth/login"
          className="text-(--color-ink-soft) hover:underline"
        >
          Volver al inicio de sesión
        </Link>
      </p>
    </form>
  )
}
