'use client'

import { useState } from 'react'
import {
  AuthSubmitButton,
  PasswordError,
  PasswordFields,
} from '@/features/auth/components/password-fields'
import { useMounted } from '@/features/auth/hooks/use-mounted'

/**
 * El formulario de «elegir una contraseña con un enlace del correo», con la máquina de estados que comparten la invitación y
 * restablecer: el enlace NO se verifica al abrir la página (un escáner de correo lo gastaría), se verifica al enviar. Cada
 * pantalla pasa su `submit` (qué action llamar), sus textos y su vista de «enlace muerto».
 *
 * `verified` = el enlace ya se verificó pero GoTrue rechazó la contraseña (`kind: 'session'`): queda con sesión y el formulario
 * sigue en modo «sólo contraseña» (el enlace no se puede volver a usar).
 * El éxito es un `redirect()` en la action: no devuelve, así que si el `await` vuelve, hubo un error.
 */
export interface SetPasswordResult {
  error: string
  kind: 'password' | 'link' | 'session'
}

export function SetPasswordForm({
  idPrefix,
  passwordLabel,
  intro,
  introVerified,
  submitLabel,
  submit,
  linkDeadView,
}: {
  idPrefix: string
  passwordLabel: string
  intro: string
  introVerified: string
  submitLabel: string
  submit: (
    password: string,
    confirmation: string,
    verified: boolean,
  ) => Promise<SetPasswordResult>
  linkDeadView: React.ReactNode
}) {
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [linkDead, setLinkDead] = useState(false)
  const [verified, setVerified] = useState(false)
  const mounted = useMounted()

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const res = await submit(password, confirmation, verified)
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
    return linkDeadView
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="text-sm text-(--color-ink-soft)">
        {verified ? introVerified : intro}
      </p>

      <PasswordFields
        idPrefix={idPrefix}
        passwordLabel={passwordLabel}
        password={password}
        confirmation={confirmation}
        onPasswordChange={setPassword}
        onConfirmationChange={setConfirmation}
      />

      <PasswordError error={error} />

      <AuthSubmitButton loading={loading} disabled={!mounted}>
        {submitLabel}
      </AuthSubmitButton>
    </form>
  )
}
