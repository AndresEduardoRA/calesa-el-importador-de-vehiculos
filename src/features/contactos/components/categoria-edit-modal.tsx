'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Modal } from '@/components/ui/modal'
import type { CategoriaActionResult } from '@/features/contactos/actions/categoria-actions'
import type { CategoriaWithCounts } from '@/features/contactos/queries/categorias'

export function CategoriaEditModal({
  categoria,
  onClose,
  onUpdate,
}: {
  categoria: CategoriaWithCounts
  onClose: () => void
  onUpdate: (id: string, formData: FormData) => Promise<CategoriaActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(formData: FormData) {
    setBusy(true)
    setError(null)
    const res = await onUpdate(categoria.id, formData)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    toast.success(`"${categoria.name}" actualizada`)
    router.refresh()
    onClose()
  }

  return (
    <Modal open onClose={onClose} title="Editar categoría" size="sm">
      <form action={handleSubmit} className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[12.5px] text-(--color-ink-soft)">Nombre</span>
          <input
            name="name"
            required
            defaultValue={categoria.name}
            className="input w-full"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[12.5px] text-(--color-ink-soft)">
            Descripción (opcional)
          </span>
          <input
            name="description"
            defaultValue={categoria.description ?? ''}
            className="input w-full"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[12.5px] text-(--color-ink-soft)">Orden</span>
          <input
            name="sort_order"
            type="number"
            step={1}
            defaultValue={categoria.sort_order}
            className="input w-full"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-(--color-rust)">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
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
            {busy && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  )
}
