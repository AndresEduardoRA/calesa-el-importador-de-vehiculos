'use client'

import { useRef, useState } from 'react'
import { Share2, UserRound } from 'lucide-react'
import type { Profile } from '@/types/database'
import { ProfilePersonalForm, ProfileSocialForm } from './profile-form'
import { AccountCard } from './account-card'
import { SessionCard } from './session-card'
import { AvailabilityCard } from './availability-card'

type ActionFn = (fd: FormData) => Promise<{ ok?: boolean; error?: string }>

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
  const personalFormRef = useRef<HTMLFormElement>(null)
  const socialFormRef = useRef<HTMLFormElement>(null)

  const dirtyFields = [...dirtyPersonal, ...dirtySocial]

  function discard() {
    setResetToken((t) => t + 1)
    setDirtyPersonal([])
    setDirtySocial([])
  }

  function save() {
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
            />
          </CardShell>
        </div>

        <div className="space-y-5">
          {isAvailable != null && (
            <AvailabilityCard isAvailable={isAvailable} />
          )}
          <AccountCard profile={profile} />
          <SessionCard />
        </div>
      </div>

      {dirtyFields.length > 0 && (
        <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-(--color-line-strong) bg-(--color-paper) p-3.5 shadow-theme-md">
          <span className="h-2 w-2 flex-none rounded-full bg-(--color-amber)" />
          <p className="min-w-0 flex-1 text-[13px] text-(--color-ink-soft)">
            <strong className="text-(--color-ink)">
              {dirtyFields.length}{' '}
              {dirtyFields.length === 1 ? 'cambio' : 'cambios'} sin guardar
            </strong>{' '}
            · {dirtyFields.join(', ')}
          </p>
          <button
            type="button"
            onClick={discard}
            className="btn btn-secondary flex-none"
          >
            Descartar
          </button>
          <button
            type="button"
            onClick={save}
            className="btn btn-copper flex-none"
          >
            Guardar cambios
          </button>
        </div>
      )}
    </div>
  )
}
