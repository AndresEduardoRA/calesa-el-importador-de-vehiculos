'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import {
  ProfileCombobox,
  type ProfilePick,
} from '@/features/contactos/components/profile-combobox'
import type { PersonaActionResult } from '@/features/contactos/actions/persona-actions'
import type { ContactPersonWithProfile } from '@/features/contactos/queries/personas'

export type PersonaFormState =
  { mode: 'create' } | { mode: 'edit'; persona: ContactPersonWithProfile }

function PersonaForm({
  state,
  companyId,
  companyName,
  onClose,
  onSaved,
  onCreate,
  onUpdate,
}: {
  state: PersonaFormState
  companyId: string
  companyName: string
  onClose: () => void
  onSaved: () => void
  onCreate: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<PersonaActionResult>
}) {
  const router = useRouter()
  const persona = state.mode === 'edit' ? state.persona : null

  const [profile, setProfile] = useState<ProfilePick>(
    persona?.profile
      ? {
          id: persona.profile.id,
          full_name: persona.profile.full_name,
          role: persona.profile.role,
        }
      : null,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(formData: FormData) {
    setBusy(true)
    setError(null)
    const res =
      state.mode === 'edit'
        ? await onUpdate(state.persona.id, formData)
        : await onCreate(companyId, formData)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    onClose()
    onSaved()
    router.refresh()
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <p className="rounded-lg bg-(--color-surface-2) px-3 py-2 text-xs text-(--color-ink-faint)">
        Empresa:{' '}
        <span className="font-medium text-(--color-ink)">{companyName}</span>
      </p>

      <Field label="Nombre completo *">
        <input
          name="full_name"
          required
          defaultValue={persona?.full_name}
          placeholder="Javier Montaño"
          className="input"
        />
      </Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Cargo">
          <input
            name="position"
            defaultValue={persona?.position ?? ''}
            placeholder="Despachante titular"
            className="input"
          />
        </Field>
        <Field label="Relación">
          <select
            name="relation"
            defaultValue={persona?.relation ?? ''}
            className="select"
          >
            <option value="">Sin especificar</option>
            {RELATION_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Teléfono">
          <input
            name="phone"
            defaultValue={persona?.phone ?? ''}
            placeholder="+591 7 1234 5566"
            className="input"
          />
        </Field>
        <Field label="Email">
          <input
            name="email"
            type="email"
            defaultValue={persona?.email ?? ''}
            placeholder="j.montano@empresa.com"
            className="input"
          />
        </Field>
      </div>

      <Field
        label="Vincular a un usuario del sistema"
        hint="Opcional. Vincular solo si esa persona además entra al sistema con su cuenta."
      >
        <ProfileCombobox value={profile} onChange={setProfile} />
      </Field>
      <input type="hidden" name="profile_id" value={profile?.id ?? ''} />

      <Field label="Notas">
        <textarea
          name="notes"
          rows={3}
          defaultValue={persona?.notes ?? ''}
          placeholder="Cómo responde, qué resuelve, horarios…"
          className="textarea"
        />
      </Field>

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      <div className="flex gap-2 border-t border-(--color-line) pt-4">
        <button
          type="submit"
          disabled={busy}
          className="btn btn-copper h-11 flex-1 justify-center"
        >
          {busy && <Loader2 size={14} className="animate-spin" />}
          {state.mode === 'edit' ? 'Guardar cambios' : 'Agregar persona'}
        </button>
        <button type="button" onClick={onClose} className="btn btn-ghost h-11">
          Cancelar
        </button>
      </div>
    </form>
  )
}

export function PersonaFormModal({
  state,
  companyId,
  companyName,
  onClose,
  onSaved,
  onCreate,
  onUpdate,
}: {
  state: PersonaFormState | null
  companyId: string
  companyName: string
  onClose: () => void
  onSaved: () => void
  onCreate: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<PersonaActionResult>
}) {
  const title = state?.mode === 'edit' ? 'Editar persona' : 'Agregar persona'
  return (
    <Modal open={state != null} onClose={onClose} title={title} size="md">
      {state && (
        <PersonaForm
          key={state.mode === 'edit' ? state.persona.id : 'create'}
          state={state}
          companyId={companyId}
          companyName={companyName}
          onClose={onClose}
          onSaved={onSaved}
          onCreate={onCreate}
          onUpdate={onUpdate}
        />
      )}
    </Modal>
  )
}
