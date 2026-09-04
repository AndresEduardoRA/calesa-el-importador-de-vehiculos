'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { initials } from '@/lib/utils'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { ContactPersonWithProfile } from '@/features/contactos/queries/personas'
import { PersonaFormModal, type PersonaFormState } from './persona-form-modal'

function PersonaCard({
  persona,
  onEdit,
  onDelete,
}: {
  persona: ContactPersonWithProfile
  onEdit: () => void
  onDelete: () => void
}) {
  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === persona.relation,
  )?.label

  return (
    <div className="card p-3.5">
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
          {initials(persona.full_name)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate font-medium">{persona.full_name}</p>
            {relationLabel && (
              <span className="badge badge-copper shrink-0">
                {relationLabel}
              </span>
            )}
          </div>
          {persona.position && (
            <p className="truncate text-[12.5px] text-(--color-ink-faint)">
              {persona.position}
            </p>
          )}
          {(persona.phone || persona.email) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-[12.5px]">
              {persona.phone && (
                <span className="font-mono text-(--color-ink-soft)">
                  {persona.phone}
                </span>
              )}
              {persona.email && (
                <span className="text-(--color-ink-soft)">{persona.email}</span>
              )}
            </p>
          )}
          {persona.notes && (
            <p className="mt-1.5 text-[12.5px] text-(--color-ink-faint)">
              {persona.notes}
            </p>
          )}
          {persona.profile_id != null && (
            <div className="badge badge-pine mt-2 inline-flex items-center gap-1">
              <Check size={11} /> Vinculado a un usuario del sistema
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            className="text-(--color-ink-faint) hover:text-(--color-copper)"
            aria-label="Editar persona"
          >
            <Pencil size={14} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="text-(--color-ink-faint) hover:text-(--color-rust)"
            aria-label="Eliminar persona"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  )
}

export function PersonasTab({
  companyId,
  companyName,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  companyId: string
  companyName: string
  onFetchPersonas: (companyId: string) => Promise<PersonasListResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onDeletePersona: (id: string) => Promise<PersonaActionResult>
}) {
  const router = useRouter()
  const { confirm, dialog: confirmDialog } = useConfirm()
  const [personas, setPersonas] = useState<ContactPersonWithProfile[] | null>(
    null,
  )
  const [error, setError] = useState<string | null>(null)
  const [formState, setFormState] = useState<PersonaFormState | null>(null)

  async function reload() {
    const res = await onFetchPersonas(companyId)
    if (res.error) {
      setError(res.error)
      return
    }
    setPersonas(res.personas ?? [])
  }

  useEffect(() => {
    let canceled = false
    onFetchPersonas(companyId).then((res) => {
      if (canceled) {
        return
      }
      if (res.error) {
        setError(res.error)
        return
      }
      setPersonas(res.personas ?? [])
    })
    return () => {
      canceled = true
    }
  }, [companyId, onFetchPersonas])

  async function handleDelete(persona: ContactPersonWithProfile) {
    const ok = await confirm(
      `Se eliminará a «${persona.full_name}». Esta acción no se puede deshacer.`,
      { title: 'Eliminar persona', confirmLabel: 'Eliminar' },
    )
    if (!ok) {
      return
    }
    setError(null)
    const res = await onDeletePersona(persona.id)
    if (res.error) {
      setError(res.error)
      return
    }
    await reload()
    router.refresh()
  }

  return (
    <div className="space-y-3 pt-4">
      {confirmDialog}

      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      {personas === null ? (
        <div className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
          <Loader2 size={14} className="animate-spin" /> Cargando…
        </div>
      ) : personas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-(--color-line-strong) p-6 text-center">
          <p className="text-[13.5px] font-semibold">Sin encargados cargados</p>
          <p className="mt-1 text-[12.5px] text-(--color-ink-faint)">
            Agregá a quién se le escribe cuando hay que coordinar algo.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {personas.map((p) => (
            <PersonaCard
              key={p.id}
              persona={p}
              onEdit={() => setFormState({ mode: 'edit', persona: p })}
              onDelete={() => handleDelete(p)}
            />
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => setFormState({ mode: 'create' })}
        className="btn btn-ghost btn-sm w-full justify-center"
      >
        <Plus size={14} /> Agregar persona
      </button>

      <PersonaFormModal
        state={formState}
        companyId={companyId}
        companyName={companyName}
        onClose={() => setFormState(null)}
        onSaved={reload}
        onCreate={onCreatePersona}
        onUpdate={onUpdatePersona}
      />
    </div>
  )
}
