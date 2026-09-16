'use client'

import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import {
  PersonaFormModal,
  type PersonaFormState,
} from '@/features/contactos/components/empresa-drawer/persona-form-modal'
import type { PersonaActionResult } from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import { PersonaRow } from './persona-row'

export function EncargadosPanel({
  empresa,
  onCreatePersona,
  onUpdatePersona,
}: {
  empresa: EmpresaWithCategories
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
}) {
  const [formState, setFormState] = useState<PersonaFormState | null>(null)

  return (
    <div className="border-(--color-line) p-5 max-sm:border-b sm:border-r">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="kicker">Encargados · {empresa.people.length}</p>
        <button
          type="button"
          onClick={() => setFormState({ mode: 'create' })}
          className="inline-flex items-center gap-1 text-xs font-medium text-(--color-copper-ink) hover:underline"
        >
          <UserPlus size={13} /> Sumar
        </button>
      </div>

      {empresa.people.length === 0 ? (
        <div className="rounded-lg border border-dashed border-(--color-line-strong) p-5 text-center">
          <p className="text-[12.5px] text-(--color-ink-faint)">
            Todavía no anotaste a nadie de esta empresa.
          </p>
          <button
            type="button"
            onClick={() => setFormState({ mode: 'create' })}
            className="btn btn-ghost btn-sm mt-2.5"
          >
            <UserPlus size={13} /> Sumar encargado
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {empresa.people.map((p) => (
            <PersonaRow key={p.id} persona={p} />
          ))}
        </div>
      )}

      <PersonaFormModal
        state={formState}
        companyId={empresa.id}
        companyName={empresa.name}
        onClose={() => setFormState(null)}
        onSaved={() => {}}
        onCreate={onCreatePersona}
        onUpdate={onUpdatePersona}
      />
    </div>
  )
}
