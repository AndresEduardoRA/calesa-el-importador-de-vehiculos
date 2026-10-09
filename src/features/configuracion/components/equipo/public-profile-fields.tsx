'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Check } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { DateTimePicker } from '@/components/ui/date-time-picker'
import { parseDateOnly, serializeDateOnly } from '@/lib/dates'
import {
  normalizePublicWhatsapp,
  parseSpecialties,
  validatePublicProfileInput,
  describeFieldErrors,
  type PublicProfileFieldErrors,
  type PublicProfileInput,
  type PublicProfilePayload,
} from '@/features/configuracion/lib/public-profile'
import type { EquipoActionResult } from '@/features/configuracion/actions/equipo-actions'
import type { Profile } from '@/types/database'

interface Draft {
  handle: string
  title: string
  whatsapp: string
  specialties: string
  startedAt: string
  sortOrder: string
}

function draftFromProfile(user: Profile): Draft {
  return {
    handle: user.handle ?? '',
    title: user.public_title ?? '',
    whatsapp: user.public_whatsapp ?? '',
    specialties: user.public_specialties.join(', '),
    startedAt: user.public_started_at ?? '',
    sortOrder: String(user.public_sort_order),
  }
}

/** Lo ya normalizado que quedó guardado, de vuelta al formato del formulario. */
function draftFromPayload(d: PublicProfilePayload): Draft {
  return {
    handle: d.handle ?? '',
    title: d.public_title ?? '',
    whatsapp: d.public_whatsapp ?? '',
    specialties: d.public_specialties.join(', '),
    startedAt: d.public_started_at ?? '',
    sortOrder: String(d.public_sort_order),
  }
}

function inputFromDraft(d: Draft): PublicProfileInput {
  return {
    handle: d.handle,
    title: d.title,
    whatsapp: d.whatsapp,
    specialties: parseSpecialties(d.specialties),
    startedAt: d.startedAt,
    sortOrder: d.sortOrder,
  }
}

function FieldError({ message }: { message: string | undefined }) {
  return message ? (
    <p role="alert" className="mt-1 text-xs text-(--color-rust-ink)">
      {message}
    </p>
  ) : null
}

/**
 * Formulario de los datos públicos de un asesor. Valida con la misma función
 * pura que el servidor (`validatePublicProfileInput`), así que lo que acá se ve
 * en rojo es exactamente lo que la acción rechazaría. El borrador es local; el
 * padre lo monta con `key` por persona.
 */
export function PublicProfileFields({
  user,
  onSave,
}: {
  user: Profile
  onSave: (
    userId: string,
    input: PublicProfileInput,
  ) => Promise<EquipoActionResult>
}) {
  const router = useRouter()
  const [draft, setDraft] = useState<Draft>(() => draftFromProfile(user))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)

  const saved0 = draftFromProfile(user)
  const dirty = (Object.keys(draft) as (keyof Draft)[]).some(
    (k) => draft[k] !== saved0[k],
  )
  const validation = validatePublicProfileInput(inputFromDraft(draft))
  const errors: PublicProfileFieldErrors = validation.ok
    ? {}
    : validation.errors

  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => ({ ...d, [key]: value }))
    setSaved(false)
    setServerError(null)
  }

  async function save() {
    if (!validation.ok) {
      setServerError(describeFieldErrors(validation.errors))
      return
    }
    setSaving(true)
    setServerError(null)
    const res = await onSave(user.id, inputFromDraft(draft))
    setSaving(false)
    if (res.error) {
      setServerError(res.error)
      return
    }
    // El borrador pasa a lo normalizado (el WhatsApp sin espacios, etc.): así
    // coincide con lo guardado y no hace falta remontar el formulario, que
    // perdería el aviso «Guardado».
    setDraft(draftFromPayload(validation.data))
    setSaved(true)
    router.refresh()
  }

  const normalizedWhatsapp = normalizePublicWhatsapp(draft.whatsapp)
  const handleChanged =
    user.is_public_profile &&
    user.handle != null &&
    draft.handle.trim() !== user.handle

  return (
    <div className="space-y-3 border-t border-(--color-line) pt-3">
      <p className="kicker">Datos públicos</p>

      <Field label="Usuario (handle)">
        <input
          className="input"
          value={draft.handle}
          onChange={(e) => set('handle', e.target.value)}
          placeholder="mi_usuario"
          autoComplete="off"
        />
        <FieldError message={errors.handle} />
        {!errors.handle && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            {draft.handle.trim()
              ? `Su página: /a/${draft.handle.trim()}. `
              : ''}
            Minúsculas, números, _ o -, de 3 a 50 caracteres. Tiene que ser
            único.
          </p>
        )}
        {handleChanged && (
          <p className="mt-1 text-xs text-(--color-copper-ink)">
            Ya está publicado: al cambiar el usuario, el enlace anterior de su
            página deja de funcionar.
          </p>
        )}
      </Field>

      <Field label="Cargo">
        <input
          className="input"
          value={draft.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Asesor de importación"
        />
        <FieldError message={errors.title} />
      </Field>

      <Field label="WhatsApp público">
        <input
          className="input"
          inputMode="tel"
          value={draft.whatsapp}
          onChange={(e) => set('whatsapp', e.target.value)}
          placeholder="+591 7123 4567"
          autoComplete="off"
        />
        <FieldError message={errors.whatsapp} />
        {!errors.whatsapp && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Con código de país. Los espacios, guiones y paréntesis se quitan
            solos
            {normalizedWhatsapp && normalizedWhatsapp !== draft.whatsapp
              ? `: se guardará ${normalizedWhatsapp}`
              : ''}
            . Es el número que ve cualquiera en el sitio, no su teléfono
            interno.
          </p>
        )}
      </Field>

      <Field label="Especialidades">
        <input
          className="input"
          value={draft.specialties}
          onChange={(e) => set('specialties', e.target.value)}
          placeholder="SUVs, Pickups, Eléctricos"
        />
        <FieldError message={errors.specialties} />
        {!errors.specialties && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Separadas por coma.
          </p>
        )}
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="En la importadora desde">
          <DateTimePicker
            mode="date"
            value={parseDateOnly(draft.startedAt)}
            onChange={(d) => set('startedAt', d ? serializeDateOnly(d) : '')}
            placeholder="Sin fecha"
          />
          <FieldError message={errors.startedAt} />
        </Field>

        <Field label="Orden en el sitio">
          <input
            className="input"
            inputMode="numeric"
            value={draft.sortOrder}
            onChange={(e) => set('sortOrder', e.target.value)}
            placeholder="0"
          />
          <FieldError message={errors.sortOrder} />
          {!errors.sortOrder && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              El número menor aparece primero.
            </p>
          )}
        </Field>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          className="btn btn-sm"
          onClick={save}
          disabled={saving || !dirty || !validation.ok}
        >
          {saving && <Loader2 size={13} className="animate-spin" />}
          Guardar datos públicos
        </button>
        {saved && !dirty && (
          <span className="flex items-center gap-1 text-xs text-(--color-pine-ink)">
            <Check size={13} /> Guardado
          </span>
        )}
      </div>
      {serverError && (
        <p role="alert" className="text-xs text-(--color-rust-ink)">
          {serverError}
        </p>
      )}
    </div>
  )
}
