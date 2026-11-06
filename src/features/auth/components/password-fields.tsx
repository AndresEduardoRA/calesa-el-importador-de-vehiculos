'use client'

import { AlertCircle, Loader2, Lock } from 'lucide-react'
import { MIN_PASSWORD_LENGTH } from '@/features/auth/lib/password-rules'

/**
 * Las piezas de «elegir una contraseña nueva», compartidas por la invitación, restablecer y la tarjeta de /perfil: los dos
 * campos (con `label`/`htmlFor`, para que los lectores de pantalla y `getByLabel` los encuentren), el aviso de error y el botón.
 */

function PasswordInput({
  id,
  label,
  value,
  onChange,
  autoComplete,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  autoComplete: 'new-password' | 'current-password'
  hint?: string
}) {
  return (
    <div className="space-y-1">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <Lock
          size={15}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
        />
        <input
          id={id}
          type="password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="input pl-9"
          autoComplete={autoComplete}
          placeholder="••••••••"
          required
        />
      </div>
      {hint && <p className="text-xs text-(--color-ink-faint)">{hint}</p>}
    </div>
  )
}

/** «Contraseña actual» (sólo /perfil). */
export function CurrentPasswordField({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (value: string) => void
}) {
  return (
    <PasswordInput
      id={id}
      label="Contraseña actual"
      value={value}
      onChange={onChange}
      autoComplete="current-password"
    />
  )
}

/** La contraseña nueva y su confirmación. Ids: `<idPrefix>-password` y `<idPrefix>-confirmation`. */
export function PasswordFields({
  idPrefix,
  passwordLabel,
  password,
  confirmation,
  onPasswordChange,
  onConfirmationChange,
}: {
  idPrefix: string
  passwordLabel: string
  password: string
  confirmation: string
  onPasswordChange: (value: string) => void
  onConfirmationChange: (value: string) => void
}) {
  return (
    <>
      <PasswordInput
        id={`${idPrefix}-password`}
        label={passwordLabel}
        value={password}
        onChange={onPasswordChange}
        autoComplete="new-password"
        hint={`Al menos ${MIN_PASSWORD_LENGTH} caracteres, con letras y números.`}
      />
      <PasswordInput
        id={`${idPrefix}-confirmation`}
        label="Repítela"
        value={confirmation}
        onChange={onConfirmationChange}
        autoComplete="new-password"
      />
    </>
  )
}

export function PasswordError({
  error,
  testId = 'password-error',
}: {
  error: string | null
  testId?: string
}) {
  if (!error) {
    return null
  }
  return (
    <div
      role="alert"
      data-testid={testId}
      className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust-ink)"
    >
      <AlertCircle size={15} className="mt-0.5 shrink-0" />
      {error}
    </div>
  )
}

/** El botón principal de los formularios de auth. */
export function AuthSubmitButton({
  loading,
  disabled,
  children,
}: {
  loading: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="submit"
      disabled={loading || disabled}
      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-brand-500 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-600 disabled:opacity-60"
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}
