'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2, Mail, Lock, AlertCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { sanitizeReturnTo } from '@/lib/return-to'
import {
  loginErrorMessage,
  signInErrorMessage,
} from '@/features/auth/lib/login-errors'
import { RECOVERY_REQUEST_PATH } from '@/features/auth/lib/recovery'

export function AdvisorLoginForm() {
  const router = useRouter()
  const params = useSearchParams()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  // `?error=` lo deja el callback de OAuth: «no invitado» si el correo de Google no tiene invitación.
  const [error, setError] = useState<string | null>(() =>
    loginErrorMessage(params.get('error')),
  )
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  // El <form> no tiene action/method (el submit lo maneja onSubmit vía JS) y
  // los inputs no tienen `name` (estado 100% controlado). Si el botón
  // recibe un click antes de que React hidrate — bundle lento, conexión
  // mala — no hay ningún listener que intercepte el submit, y el navegador
  // ejecuta su acción nativa: recarga a la URL actual con un GET sin datos
  // (sin `name` no hay nada que serializar), perdiendo lo escrito. Server-
  // renderizado en `false` (mismo valor en cliente antes del primer efecto,
  // sin mismatch de hidratación): el botón queda deshabilitado hasta que el
  // `useEffect` confirma que React ya está montado y sus listeners activos.
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    // Si el usuario ya escribió en los inputs mientras la página cargaba
    // (conexión lenta, todavía sin hidratar), el valor vive solo en el DOM:
    // `email`/`password` siguen en su `useState('')` inicial porque
    // `onChange` no estaba conectado. Sembrarlos acá, en el mismo efecto que
    // marca `mounted`, evita que el próximo render (disparado por
    // `setMounted`) reconcilie el input controlado contra el estado vacío y
    // borre en silencio lo ya tecleado — confirmado en vivo: sin este seed,
    // el valor del input pasa de "owner@importadora.bo" a "" en el instante
    // exacto en que el botón se habilita.
    if (emailRef.current?.value) {
      setEmail(emailRef.current.value)
    }
    if (passwordRef.current?.value) {
      setPassword(passwordRef.current.value)
    }
    setMounted(true)
  }, [])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (error) {
      setError(signInErrorMessage(error.code))
      setLoading(false)
      return
    }
    router.push(sanitizeReturnTo(params.get('next')) ?? '/dashboard')
    router.refresh()
  }

  // «¿Olvidaste tu contraseña?» lleva el correo que ya escribieron, para que no lo tengan que repetir.
  const recoverHref = email.trim()
    ? `${RECOVERY_REQUEST_PATH}?email=${encodeURIComponent(email.trim())}`
    : RECOVERY_REQUEST_PATH

  async function loginWithGoogle() {
    setGoogleLoading(true)
    const supabase = createClient()
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    })
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1">
          <label className="label">Correo electrónico</label>
          <div className="relative">
            <Mail
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
            <input
              ref={emailRef}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input pl-9"
              placeholder="tu@correo.com"
              autoComplete="email"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="label">Contraseña</label>
          <div className="relative">
            <Lock
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
            />
            <input
              ref={passwordRef}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input pl-9"
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>
          <div className="flex justify-end pt-0.5">
            <Link
              href={recoverHref}
              data-testid="forgot-password-link"
              className="text-xs font-semibold text-(--color-copper-ink) hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            data-testid="login-error"
            className="flex items-start gap-2.5 rounded-2xl border border-(--color-rust) bg-(--color-rust-soft) px-4 py-3 text-sm text-(--color-rust)"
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
          Ingresar
        </button>
      </form>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-(--color-line)" />
        <span className="text-xs text-(--color-ink-faint)">o</span>
        <div className="h-px flex-1 bg-(--color-line)" />
      </div>
      <button
        onClick={loginWithGoogle}
        disabled={googleLoading}
        className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-(--color-line) bg-(--color-surface) px-7 py-3.5 text-sm font-semibold text-(--color-ink) transition hover:bg-(--color-surface-2) disabled:opacity-60"
      >
        {googleLoading ? (
          <Loader2 size={16} className="animate-spin" />
        ) : (
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908C16.658 14.408 17.64 12.1 17.64 9.2z"
            />
            <path
              fill="#34A853"
              d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"
            />
            <path
              fill="#FBBC05"
              d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"
            />
            <path
              fill="#EA4335"
              d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z"
            />
          </svg>
        )}
        Continuar con Google
      </button>

      <p className="text-center text-xs text-(--color-ink-faint)">
        El acceso al panel es sólo por invitación.
      </p>
    </div>
  )
}
