'use client'

import { useState } from 'react'
import { Loader2, Mail } from 'lucide-react'
import { toast } from 'sonner'
import {
  changePassword,
  sendMyPasswordLink,
} from '@/features/perfil/actions/password-actions'
import {
  AuthSubmitButton,
  CurrentPasswordField,
  PasswordError,
  PasswordFields,
} from '@/features/auth/components/password-fields'
import { useCooldown } from '@/features/auth/hooks/use-cooldown'
import { useMounted } from '@/features/auth/hooks/use-mounted'
import {
  RECOVERY_COOLDOWN_SECONDS,
  cooldownStorageKey,
} from '@/features/auth/lib/recovery'
import { linkSentMessage } from '@/features/perfil/lib/password'

/**
 * Card «Contraseña» de /perfil (parte 4b de `auth`): cambiarla pidiendo la actual, y —debajo— la salida para quien no tiene una
 * (entra sólo con Google) o no la recuerda: un enlace por correo al mismo `/auth/restablecer` del login.
 *
 * Todos ven el mismo formulario: la pantalla no sabe qué cuentas tienen contraseña (`auth.users.encrypted_password` no se
 * expone), así que la sugerencia del enlace va siempre visible y se repite si la actual no coincide. Al cambiarla se cierran las
 * demás sesiones y ésta queda abierta.
 *
 * Es una tarjeta con su propio botón, FUERA de la barra de guardado unificada de /perfil: una contraseña a medio escribir no es un
 * «cambio sin guardar» de los datos personales.
 */
export function PasswordCard({ email }: { email: string }) {
  const [current, setCurrent] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [sending, setSending] = useState(false)
  const mounted = useMounted()
  // La misma espera que en «pedir el enlace» del login: es la misma clave, así que no se puede saltar de una pantalla a otra.
  const { left, start } = useCooldown(cooldownStorageKey(email))

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const res = await changePassword(current, password, confirmation)
    setSaving(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setCurrent('')
    setPassword('')
    setConfirmation('')
    if (res.warning) {
      toast.warning(res.warning)
    } else {
      toast.success('Contraseña actualizada. Cerramos tus otras sesiones.')
    }
  }

  async function onSendLink() {
    setSending(true)
    setError(null)
    const res = await sendMyPasswordLink()
    setSending(false)
    if (res.error) {
      setError(res.error)
      return
    }
    start(RECOVERY_COOLDOWN_SECONDS)
    toast.success(linkSentMessage(email))
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
      <div className="border-b border-(--color-line) bg-(--color-surface) px-4.5 py-3.5">
        <p className="text-[13px] font-semibold">Contraseña</p>
      </div>
      <div className="space-y-4 p-4.5">
        <form
          onSubmit={onSubmit}
          className="space-y-4"
          noValidate
          data-testid="password-form"
        >
          <CurrentPasswordField
            id="perfil-current-password"
            value={current}
            onChange={setCurrent}
          />
          <PasswordFields
            idPrefix="perfil-new"
            passwordLabel="Contraseña nueva"
            password={password}
            confirmation={confirmation}
            onPasswordChange={setPassword}
            onConfirmationChange={setConfirmation}
          />

          <PasswordError error={error} />

          <AuthSubmitButton loading={saving} disabled={!mounted}>
            Cambiar contraseña
          </AuthSubmitButton>
        </form>

        <div className="border-t border-(--color-line)/60 pt-3.5">
          <p className="text-xs text-(--color-ink-soft)">
            ¿Entras con Google y nunca creaste una contraseña, o no recuerdas la
            actual? Puedes pedir un enlace a <strong>{email}</strong> para
            elegir una nueva.
          </p>
          <button
            type="button"
            onClick={onSendLink}
            disabled={!mounted || sending || left > 0}
            data-testid="send-password-link"
            className="btn btn-ghost btn-sm mt-2 inline-flex items-center gap-1.5"
          >
            {sending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Mail size={14} />
            )}
            {left > 0
              ? `Podrás pedir otro en ${left} s`
              : 'Envíame un enlace por correo'}
          </button>
        </div>
      </div>
    </div>
  )
}
