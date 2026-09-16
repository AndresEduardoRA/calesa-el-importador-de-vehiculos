'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Trash2, UserPlus } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { initials } from '@/lib/utils'
import {
  PersonaFormModal,
  type PersonaFormState,
} from '@/features/contactos/components/empresa-drawer/persona-form-modal'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { ContactPersonWithProfile } from '@/features/contactos/queries/personas'

/**
 * Mismo avatar + `nombre` + `puesto · teléfono` que `empresa-ficha/persona-row.tsx`,
 * más un botón de quitar: acá sí hace falta (la ficha solo lee, este form
 * también sostiene el alta/baja de encargados sin pasar por "Guardar cambios").
 */
function EncargadoRow({
  persona,
  onDelete,
}: {
  persona: ContactPersonWithProfile
  onDelete: () => void
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-bold text-(--color-ink-soft)">
        {initials(persona.full_name)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] leading-tight font-medium">
          {persona.full_name}
        </p>
        <p className="truncate text-[11.5px] leading-tight text-(--color-ink-faint)">
          {[persona.position, persona.phone].filter(Boolean).join(' · ') || '—'}
        </p>
      </div>
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Quitar a ${persona.full_name}`}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-(--color-line) text-(--color-ink-faint) hover:border-(--color-rust) hover:text-(--color-rust)"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )
}

export function EncargadosField({
  companyId,
  companyName,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  /** `null` en alta antes del primer guardado: todavía no hay empresa a la
   *  que colgarle encargados. */
  companyId: string | null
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

  async function reload(id: string) {
    const res = await onFetchPersonas(id)
    if (res.error) {
      setError(res.error)
      return
    }
    setPersonas(res.personas ?? [])
  }

  useEffect(() => {
    if (!companyId) {
      return
    }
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
      `Se quitará a «${persona.full_name}» de esta empresa. Esta acción no se puede deshacer.`,
      { title: 'Quitar encargado', confirmLabel: 'Quitar' },
    )
    if (!ok || !companyId) {
      return
    }
    setError(null)
    const res = await onDeletePersona(persona.id)
    if (res.error) {
      setError(res.error)
      return
    }
    await reload(companyId)
    router.refresh()
  }

  if (!companyId) {
    return (
      <div className="rounded-lg border border-dashed border-(--color-line-strong) p-4 text-center">
        <p className="text-[12.5px] text-(--color-ink-faint)">
          Guardá la empresa primero para poder sumarle encargados.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-2.5">
      {confirmDialog}
      {error && <p className="text-sm text-(--color-rust)">{error}</p>}

      {personas === null ? (
        <div className="flex items-center gap-2 text-sm text-(--color-ink-faint)">
          <Loader2 size={14} className="animate-spin" /> Cargando…
        </div>
      ) : personas.length === 0 ? (
        <div className="rounded-lg border border-dashed border-(--color-line-strong) p-5 text-center">
          <p className="text-[12.5px] text-(--color-ink-faint)">
            Todavía no anotaste a nadie de esta empresa.
          </p>
          <button
            type="button"
            onClick={() => setFormState({ mode: 'create' })}
            className="btn btn-ghost btn-sm relative mt-2.5 after:absolute after:-inset-2 after:content-['']"
          >
            <UserPlus size={13} /> Sumar encargado
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            {personas.map((p) => (
              <EncargadoRow
                key={p.id}
                persona={p}
                onDelete={() => handleDelete(p)}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => setFormState({ mode: 'create' })}
            className="relative inline-flex items-center gap-1 text-xs font-medium text-(--color-copper-ink) after:absolute after:-inset-4 after:content-[''] hover:underline"
          >
            <UserPlus size={13} /> Sumar
          </button>
        </>
      )}

      <PersonaFormModal
        state={formState}
        companyId={companyId}
        companyName={companyName}
        onClose={() => setFormState(null)}
        onSaved={() => reload(companyId)}
        onCreate={onCreatePersona}
        onUpdate={onUpdatePersona}
      />
    </div>
  )
}
