'use client'

import { Loader2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'

export function NewStateForm({
  open,
  busy,
  error,
  nextSortOrder,
  onClose,
  onSubmit,
}: {
  open: boolean
  busy: boolean
  error: string | null
  nextSortOrder: number
  onClose: () => void
  onSubmit: (fd: FormData) => void
}) {
  return (
    <Modal open={open} onClose={onClose} title="Nuevo estado" size="sm">
      <form action={onSubmit} className="grid gap-3">
        <Field label="Nombre *">
          <input name="name" required autoFocus className="input" />
        </Field>
        <Field label="Descripción">
          <input name="description" className="input" />
        </Field>
        <div className="flex gap-3">
          <div className="flex-1">
            <Field label="Color">
              <input
                name="color"
                type="color"
                defaultValue="#a8541f"
                className="input h-10 p-1"
              />
            </Field>
          </div>
          <div className="w-24 flex-none">
            <Field label="Orden">
              <input
                name="sort_order"
                type="number"
                defaultValue={nextSortOrder}
                className="input"
              />
            </Field>
          </div>
        </div>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_initial" /> Estado inicial
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="is_final" /> Estado final
          </label>
        </div>

        {error && <p className="m-0 text-sm text-(--color-rust)">{error}</p>}

        <div className="mt-1 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={14} className="animate-spin" />} Crear
            estado
          </button>
        </div>
      </form>
    </Modal>
  )
}
