'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Check, ExternalLink, Globe, Camera } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { cn, initials } from '@/lib/utils'
import { resizeToWebp, uploadAvatar } from '@/lib/supabase/avatar'
import {
  CountryDialCodeSelect,
  parseDialCode,
  type CountryItem,
} from '@/components/ui/country-dial-code-select'
import {
  HANDLE_CHARS_MESSAGE,
  HANDLE_CHARS_RE,
} from '@/features/perfil/lib/handle'
import type { Profile } from '@/types/database'

type ActionFn = (fd: FormData) => Promise<{ ok?: boolean; error?: string }>

const MAX_FILE = 10 * 1024 * 1024 // 10MB antes de comprimir

function useFormAction(
  action: ActionFn,
  prepare?: (fd: FormData) => Promise<void>,
) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(fd: FormData) {
    setSaving(true)
    setError(null)
    setDone(false)
    try {
      if (prepare) {
        await prepare(fd)
      }
      const res = await action(fd)
      if (res.error) {
        setError(res.error)
        return
      }
      setDone(true)
      router.refresh()
      setTimeout(() => setDone(false), 3000)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error al guardar')
    } finally {
      setSaving(false)
    }
  }

  return { saving, done, error, submit }
}

/**
 * Estado de guardado inline (sin botón — el submit lo dispara la barra
 * unificada de `PerfilScreen` vía `requestSubmit()` sobre el `<form>`).
 */
function SaveStatusLine({
  saving,
  done,
  error,
}: {
  saving: boolean
  done: boolean
  error: string | null
}) {
  if (!saving && !done && !error) {
    return null
  }
  return (
    <div className="mt-5 flex items-center gap-2 border-t border-(--color-line) pt-4 text-sm">
      {saving && (
        <span className="flex items-center gap-1.5 text-(--color-ink-soft)">
          <Loader2 size={14} className="animate-spin" />
          Guardando…
        </span>
      )}
      {done && (
        <span className="flex items-center gap-1.5 text-(--color-pine-ink)">
          <Check size={14} />
          Guardado
        </span>
      )}
      {error && <span className="text-(--color-rust)">{error}</span>}
    </div>
  )
}

function SocialField({
  name,
  label,
  defaultValue,
  prefix,
  placeholder = 'usuario',
  hint,
  rawUrl = false,
  onDirty,
}: {
  name: string
  label: string
  defaultValue: string
  prefix: string
  placeholder?: string
  hint?: string
  rawUrl?: boolean
  onDirty?: () => void
}) {
  const [value, setValue] = useState(defaultValue)

  const href = rawUrl
    ? value.startsWith('http')
      ? value
      : `https://${value}`
    : `https://${prefix}${value}`
  const display = rawUrl ? value : `${prefix}${value}`

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label className="label mb-0">{label}</label>
        <span
          className={cn(
            'rounded-md px-1.5 py-0.5 text-[10.5px] font-medium',
            value
              ? 'bg-(--color-pine-soft) text-(--color-pine-ink)'
              : 'bg-(--color-surface-3) text-(--color-ink-faint)',
          )}
        >
          {value ? 'visible' : 'vacío'}
        </span>
      </div>
      <input
        name={name}
        className="input"
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          if (e.target.value !== defaultValue) {
            onDirty?.()
          }
        }}
        placeholder={placeholder}
      />
      {hint && <p className="mt-1 text-xs text-(--color-ink-faint)">{hint}</p>}
      {value && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 flex w-fit max-w-full items-center gap-1 text-xs text-(--color-ink-faint) hover:text-(--color-copper) hover:underline"
        >
          <ExternalLink size={10} className="shrink-0" />
          <span className="truncate">{display}</span>
        </a>
      )}
    </div>
  )
}

export function ProfilePersonalForm({
  profile,
  action,
  siteUrl,
  formRef,
  onDirtyChange,
}: {
  profile: Profile
  action: ActionFn
  siteUrl: string
  /** El padre (`PerfilScreen`) lo usa para disparar `requestSubmit()` desde la barra unificada. */
  formRef?: React.Ref<HTMLFormElement>
  onDirtyChange?: (fields: string[]) => void
}) {
  const [preview, setPreview] = useState<string | null>(
    profile.avatar_url ?? null,
  )
  const blobRef = useRef<Blob | null>(null)
  const removedRef = useRef(false)
  const objUrlRef = useRef<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)

  const [processing, setProcessing] = useState(false)

  const [handle, setHandle] = useState(profile.handle ?? '')
  const [handleError, setHandleError] = useState<string | null>(null)

  const [phoneCountry, setPhoneCountry] = useState<CountryItem>(
    () => parseDialCode(profile.phone ?? '').country,
  )
  const [phoneLocal, setPhoneLocal] = useState<string>(
    () => parseDialCode(profile.phone ?? '').local,
  )

  const [dirtyFields, setDirtyFields] = useState<Set<string>>(new Set())
  const isDirty = dirtyFields.size > 0

  function markDirty(label: string) {
    if (dirtyFields.has(label)) {
      return
    }
    const next = new Set(dirtyFields).add(label)
    setDirtyFields(next)
    onDirtyChange?.(Array.from(next))
  }

  function unmarkDirty(label: string) {
    if (!dirtyFields.has(label)) {
      return
    }
    const next = new Set(dirtyFields)
    next.delete(label)
    setDirtyFields(next)
    onDirtyChange?.(Array.from(next))
  }

  // Corre antes del server action: sube avatar y combina código de país + número
  async function prepare(fd: FormData) {
    if (blobRef.current) {
      fd.set('avatar_url', await uploadAvatar(blobRef.current, profile.id))
    } else if (removedRef.current) {
      fd.set('avatar_url', '')
    } else {
      fd.set('avatar_url', profile.avatar_url ?? '')
    }
    const local = phoneLocal.trim()
    fd.set('phone', local ? phoneCountry.dialCode + local : '')
  }

  const { saving, done, error, submit } = useFormAction(action, prepare)

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // permite re-elegir el mismo archivo
    if (!file) {
      return
    }
    // Solo rechaza si el navegador informa un MIME no-imagen con certeza: un
    // HEIC sin MIME asociado (`file.type === ''`) pasa igual, y
    // `resizeToWebp`/`decodeImageFile` da su mensaje específico más abajo.
    if (file.type && !file.type.startsWith('image/')) {
      setPickError('El archivo no es una imagen')
      return
    }
    if (file.size > MAX_FILE) {
      setPickError('La imagen supera los 10MB')
      return
    }
    setProcessing(true)
    try {
      const blob = await resizeToWebp(file, 1024, 0.75)
      blobRef.current = blob
      removedRef.current = false
      if (objUrlRef.current) {
        URL.revokeObjectURL(objUrlRef.current)
      }
      objUrlRef.current = URL.createObjectURL(blob)
      setPreview(objUrlRef.current)
      setPickError(null)
      markDirty('Foto de perfil')
    } catch (err) {
      setPickError(
        err instanceof Error ? err.message : 'No se pudo procesar la imagen',
      )
    } finally {
      setProcessing(false)
    }
  }

  function onRemove() {
    blobRef.current = null
    removedRef.current = true
    if (objUrlRef.current) {
      URL.revokeObjectURL(objUrlRef.current)
    }
    objUrlRef.current = null
    setPreview(null)
    setPickError(null)
    if (profile.avatar_url) {
      markDirty('Foto de perfil')
    } else {
      unmarkDirty('Foto de perfil')
    }
  }

  function onHandleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setHandle(val)
    setHandleError(
      val && !HANDLE_CHARS_RE.test(val) ? HANDLE_CHARS_MESSAGE : null,
    )
    if (val !== (profile.handle ?? '')) {
      markDirty('Usuario')
    } else {
      unmarkDirty('Usuario')
    }
  }

  return (
    <form
      ref={formRef}
      id="personal-form"
      action={submit}
      className="space-y-5"
    >
      <div className="flex items-center gap-4">
        <label className="relative h-20 w-20 shrink-0 cursor-pointer group">
          <div className="h-20 w-20 overflow-hidden rounded-full bg-(--color-surface-2) flex items-center justify-center text-xl font-semibold text-(--color-ink-soft) ring-2 ring-(--color-line)">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              initials(profile.full_name)
            )}
          </div>
          <div
            className={cn(
              'absolute inset-0 rounded-full flex items-center justify-center transition-colors',
              processing ? 'bg-black/50' : 'bg-black/0 group-hover:bg-black/40',
            )}
          >
            {processing ? (
              <Loader2 size={20} className="text-white animate-spin" />
            ) : (
              <Camera
                size={18}
                className="text-white opacity-0 group-hover:opacity-100 transition-opacity"
              />
            )}
          </div>
          <input
            type="file"
            accept="image/*"
            onChange={onPick}
            disabled={processing}
            className="hidden"
          />
        </label>

        <div className="space-y-1.5">
          {preview && (
            <button
              type="button"
              onClick={onRemove}
              className="block rounded-lg border border-(--color-line) px-3 py-1.5 text-sm text-(--color-ink-soft) transition-colors hover:border-(--color-rust) hover:text-(--color-rust)"
            >
              Quitar foto
            </button>
          )}
          {pickError ? (
            <p className="text-xs text-(--color-rust)">{pickError}</p>
          ) : (
            <p className="text-xs text-(--color-ink-faint)">
              Clic en la foto para cambiarla
              <br />
              JPG, PNG o WEBP · máx. 10 MB
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre completo *">
          <input
            name="full_name"
            required
            className="input"
            defaultValue={profile.full_name}
            onChange={() => markDirty('Nombre')}
          />
        </Field>
        <Field label="Teléfono">
          <div className="flex gap-2">
            <CountryDialCodeSelect
              value={phoneCountry.code}
              onChange={(c) => {
                setPhoneCountry(c)
                markDirty('Teléfono')
              }}
              className="w-40 shrink-0"
            />
            <input
              className="input flex-1"
              value={phoneLocal}
              onChange={(e) => {
                setPhoneLocal(e.target.value)
                markDirty('Teléfono')
              }}
              placeholder="71234567"
            />
          </div>
        </Field>

        {/* Handle — validación en tiempo real */}
        <div>
          <label className="label">Usuario (handle)</label>
          <input
            name="handle"
            className={cn(
              'input',
              handleError && 'outline-2 outline-(--color-rust)',
            )}
            value={handle}
            onChange={onHandleChange}
            placeholder="mi_usuario"
          />
          {handleError ? (
            <p className="mt-1 text-xs text-(--color-rust)">{handleError}</p>
          ) : handle ? (
            <p className="mt-1 flex items-center gap-1 text-xs text-(--color-ink-faint)">
              <Globe size={10} className="shrink-0" />
              {siteUrl}/u/{handle}
            </p>
          ) : (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              Solo minúsculas, números, _ o -
            </p>
          )}
        </div>

        <Field label="Dirección / Ubicación">
          <input
            name="address"
            className="input"
            defaultValue={profile.address ?? ''}
            placeholder="Ciudad, País"
            onChange={() => markDirty('Dirección')}
          />
        </Field>
      </div>

      <Field label="Bio">
        <textarea
          name="bio"
          className="textarea min-h-20"
          defaultValue={profile.bio ?? ''}
          placeholder="Cuéntanos un poco sobre ti..."
          onChange={() => markDirty('Bio')}
        />
      </Field>

      <SaveStatusLine saving={saving} done={done} error={error} />
      {!isDirty && !saving && !done && !error && (
        <p className="pt-1 text-xs text-(--color-ink-faint)">
          Sin cambios pendientes.
        </p>
      )}
    </form>
  )
}

export function ProfileSocialForm({
  profile,
  action,
  formRef,
  onDirtyChange,
}: {
  profile: Profile
  action: ActionFn
  formRef?: React.Ref<HTMLFormElement>
  onDirtyChange?: (fields: string[]) => void
}) {
  const { saving, done, error, submit } = useFormAction(action)
  const [dirtyFields, setDirtyFields] = useState<Set<string>>(new Set())

  function markDirty(label: string) {
    if (dirtyFields.has(label)) {
      return
    }
    const next = new Set(dirtyFields).add(label)
    setDirtyFields(next)
    onDirtyChange?.(Array.from(next))
  }

  return (
    <form ref={formRef} id="social-form" action={submit} className="space-y-4">
      <div className="grid gap-5 sm:grid-cols-2">
        <SocialField
          name="website"
          label="Sitio web"
          defaultValue={profile.website ?? ''}
          prefix=""
          placeholder="tusitio.com"
          rawUrl
          onDirty={() => markDirty('Sitio web')}
        />
        <SocialField
          name="social_wa"
          label="WhatsApp"
          defaultValue={profile.social_wa ?? ''}
          prefix="wa.me/"
          placeholder="+59171234567"
          hint="Solo número con código de país, ej. +59171234567 sin espacios ni guiones"
          onDirty={() => markDirty('WhatsApp')}
        />
        <SocialField
          name="social_fb"
          label="Facebook"
          defaultValue={profile.social_fb ?? ''}
          prefix="facebook.com/"
          placeholder="usuario"
          onDirty={() => markDirty('Facebook')}
        />
        <SocialField
          name="social_ig"
          label="Instagram"
          defaultValue={profile.social_ig ?? ''}
          prefix="instagram.com/"
          placeholder="usuario"
          onDirty={() => markDirty('Instagram')}
        />
        <SocialField
          name="social_x"
          label="X / Twitter"
          defaultValue={profile.social_x ?? ''}
          prefix="x.com/"
          placeholder="usuario"
          onDirty={() => markDirty('X')}
        />
        <SocialField
          name="social_tiktok"
          label="TikTok"
          defaultValue={profile.social_tiktok ?? ''}
          prefix="tiktok.com/@"
          placeholder="usuario"
          onDirty={() => markDirty('TikTok')}
        />
        <SocialField
          name="social_yt"
          label="YouTube"
          defaultValue={profile.social_yt ?? ''}
          prefix="youtube.com/@"
          placeholder="canal"
          onDirty={() => markDirty('YouTube')}
        />
      </div>
      <SaveStatusLine saving={saving} done={done} error={error} />
      {dirtyFields.size === 0 && !saving && !done && !error && (
        <p className="pt-1 text-xs text-(--color-ink-faint)">
          Sin cambios pendientes.
        </p>
      )}
    </form>
  )
}
