'use client'

import { useRef, useState } from 'react'
import { Loader2, Share2, UserRound } from 'lucide-react'
import type { Profile } from '@/types/database'
import {
  ProfilePersonalForm,
  ProfileSocialForm,
  type SaveStatus,
} from './profile-form'
import { AccountCard } from './account-card'
import { SessionCard } from './session-card'
import { PasswordCard } from './password-card'
import { AvailabilityCard } from './availability-card'

type ActionFn = (fd: FormData) => Promise<{ ok?: boolean; error?: string }>

const IDLE: SaveStatus = { saving: false, error: null }

function CardShell({
  icon,
  title,
  subtitle,
  children,
}: {
  icon: React.ReactNode
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-card-bg) shadow-theme-sm">
      <div className="flex items-center gap-2 border-b border-(--color-line) bg-(--color-surface) px-4.5 py-3.5">
        <span className="text-(--color-copper)">{icon}</span>
        <p className="flex-1 text-[13px] font-semibold">{title}</p>
        {subtitle && (
          <p className="text-[11.5px] text-(--color-ink-faint)">{subtitle}</p>
        )}
      </div>
      <div className="p-4.5">{children}</div>
    </div>
  )
}

/**
 * Dueño de la barra de guardado unificada. Cada form (`ProfilePersonalForm`/
 * `ProfileSocialForm`) sigue con su propio `useFormAction`/submit — acá solo
 * se agregan sus resúmenes de campos sucios (`onDirtyChange`) y se dispara
 * `requestSubmit()` sobre el que corresponda. "Descartar" remonta ambos
 * forms con un `key` incremental: React descarta su estado local (vuelve a
 * los valores derivados de `profile`) sin tocar nada del lado del servidor.
 *
 * El resultado también llega acá (`onStatusChange`): la barra es lo único
 * que está siempre a la vista. Un form que guardó bien vacía sus campos
 * sucios, así que la barra se va sola cuando no queda nada pendiente; el que
 * falló los deja marcados y su error se lee en la barra.
 */
export function PerfilScreen({
  profile,
  siteUrl,
  updateProfile,
  updateSocial,
  isAvailable,
}: {
  profile: Profile
  siteUrl: string
  updateProfile: ActionFn
  updateSocial: ActionFn
  /** `web_advisor_queue.is_available`; `null` fuera de `role === 'advisor'`. */
  isAvailable: boolean | null
}) {
  const [resetToken, setResetToken] = useState(0)
  const [dirtyPersonal, setDirtyPersonal] = useState<string[]>([])
  const [dirtySocial, setDirtySocial] = useState<string[]>([])
  const [personalStatus, setPersonalStatus] = useState<SaveStatus>(IDLE)
  const [socialStatus, setSocialStatus] = useState<SaveStatus>(IDLE)
  const personalFormRef = useRef<HTMLFormElement>(null)
  const socialFormRef = useRef<HTMLFormElement>(null)

  const dirtyFields = [...dirtyPersonal, ...dirtySocial]
  const saving = personalStatus.saving || socialStatus.saving
  // Un error vale mientras su tarjeta tenga algo pendiente: si quien falló
  // deshizo el cambio, su mensaje no reaparece al editar la otra tarjeta. El
  // mismo mensaje en las dos (sesión vencida) se muestra una vez.
  const errors = [
    ...new Set(
      [
        dirtyPersonal.length > 0 ? personalStatus.error : null,
        dirtySocial.length > 0 ? socialStatus.error : null,
      ].filter((e) => e != null),
    ),
  ]

  function discard() {
    setResetToken((t) => t + 1)
    setDirtyPersonal([])
    setDirtySocial([])
    setPersonalStatus(IDLE)
    setSocialStatus(IDLE)
  }

  function save() {
    if (saving) {
      return
    }
    if (dirtyPersonal.length > 0) {
      personalFormRef.current?.requestSubmit()
    }
    if (dirtySocial.length > 0) {
      socialFormRef.current?.requestSubmit()
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <CardShell icon={<UserRound size={15} />} title="Datos personales">
            <ProfilePersonalForm
              key={`personal-${resetToken}`}
              profile={profile}
              action={updateProfile}
              siteUrl={siteUrl}
              formRef={personalFormRef}
              onDirtyChange={setDirtyPersonal}
              onStatusChange={setPersonalStatus}
            />
          </CardShell>

          <CardShell
            icon={<Share2 size={15} />}
            title="Redes y contacto"
            subtitle="Se muestran en tu perfil público"
          >
            <ProfileSocialForm
              key={`social-${resetToken}`}
              profile={profile}
              action={updateSocial}
              formRef={socialFormRef}
              onDirtyChange={setDirtySocial}
              onStatusChange={setSocialStatus}
            />
          </CardShell>
        </div>

        <div className="space-y-5">
          {isAvailable != null && (
            <AvailabilityCard isAvailable={isAvailable} />
          )}
          <AccountCard profile={profile} />
          <PasswordCard email={profile.email} />
          <SessionCard />
        </div>
      </div>

      {dirtyFields.length > 0 && (
        // `lg:pr-20`: desde 1024px la burbuja del chat (56px, `fixed right-6
        // bottom-6 z-40`) flota sobre la esquina derecha de la barra y tapaba
        // un cuarto de «Guardar cambios». La barra le deja ese hueco libre.
        <div
          data-testid="perfil-save-bar"
          className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-(--color-line-strong) bg-(--color-paper) p-3.5 shadow-theme-md lg:pr-20"
        >
          {/* Bajo `sm` el texto ocupa la fila entera y los botones bajan a la
              siguiente: al lado de los dos botones le quedaban ~35px y partía
              una palabra por línea. */}
          <div className="flex min-w-0 flex-1 basis-full items-start gap-3 sm:basis-0 sm:items-center">
            <span className="mt-1.5 h-2 w-2 flex-none rounded-full bg-(--color-amber) sm:mt-0" />
            <div className="min-w-0">
              <p className="text-[13px] text-(--color-ink-soft)">
                <strong className="text-(--color-ink)">
                  {dirtyFields.length}{' '}
                  {dirtyFields.length === 1 ? 'cambio' : 'cambios'} sin guardar
                </strong>{' '}
                · {dirtyFields.join(', ')}
              </p>
              {errors.map((message) => (
                <p
                  key={message}
                  role="alert"
                  className="mt-0.5 text-[13px] text-(--color-rust-ink)"
                >
                  {message}
                </p>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={discard}
            disabled={saving}
            className="btn btn-secondary flex-1 sm:flex-none"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="btn btn-copper flex-1 sm:flex-none"
          >
            {saving ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                Guardando…
              </>
            ) : (
              'Guardar cambios'
            )}
          </button>
        </div>
      )}
    </div>
  )
}
