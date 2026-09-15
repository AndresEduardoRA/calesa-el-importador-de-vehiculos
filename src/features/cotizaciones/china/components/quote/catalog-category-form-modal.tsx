'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { Switch } from '@/components/ui/switch'
import {
  createCategory,
  updateCategory,
} from '@/features/cotizaciones/catalog-actions'
import type { CatalogCategory } from '@/types/database'

interface CategoryForm {
  name: string
  description: string
  sort_order: string
  is_active: boolean
}

function emptyForm(sortOrder: number): CategoryForm {
  return {
    name: '',
    description: '',
    sort_order: String(sortOrder),
    is_active: true,
  }
}

function formFromCategory(c: CatalogCategory): CategoryForm {
  return {
    name: c.name,
    description: c.description ?? '',
    sort_order: String(c.sort_order),
    is_active: c.is_active,
  }
}

/**
 * Alta/edición de una categoría, en su propia modal — anidada sobre el
 * listado (`CatalogCategoryModal`), que a su vez va sobre `CatalogVehicleModal`.
 * El padre la remonta con `key={category?.id ?? 'new'}` cada vez que cambia
 * el target, así el form parte de los valores correctos sin un efecto que
 * pise el estado tras el primer render.
 */
export function CatalogCategoryFormModal({
  open,
  onClose,
  category,
  nextSortOrder,
  zIndex,
}: {
  open: boolean
  onClose: () => void
  /** `null` = creación. */
  category: CatalogCategory | null
  /** `sort_order` sugerido para una categoría nueva. */
  nextSortOrder: number
  zIndex: number
}) {
  const router = useRouter()
  const [form, setForm] = useState<CategoryForm>(() =>
    category ? formFromCategory(category) : emptyForm(nextSortOrder),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = <K extends keyof CategoryForm>(k: K, val: CategoryForm[K]) =>
    setForm((f) => ({ ...f, [k]: val }))

  async function save() {
    const name = form.name.trim()
    if (!name) {
      setError('El nombre es obligatorio.')
      return
    }
    const sortOrder = Number(form.sort_order.trim())
    const payload = {
      name,
      description: form.description.trim() || null,
      sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
      is_active: form.is_active,
    }

    setBusy(true)
    setError(null)
    const res = category
      ? await updateCategory(category.id, payload)
      : await createCategory(payload)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    toast.success(category ? 'Categoría actualizada' : 'Categoría creada')
    router.refresh()
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      size="md"
      zIndex={zIndex}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre *">
            <input
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
              className="input text-sm"
              autoFocus
            />
          </Field>
          <Field label="Orden">
            <input
              type="number"
              value={form.sort_order}
              onChange={(e) => set('sort_order', e.target.value)}
              className="input tabular text-sm"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Descripción">
              <input
                value={form.description}
                onChange={(e) => set('description', e.target.value)}
                className="input text-sm"
              />
            </Field>
          </div>
        </div>

        <Switch
          checked={form.is_active}
          onChange={(v) => set('is_active', v)}
          label="Activa"
          hint="Las categorías inactivas no se ofrecen al elegir del catálogo."
          size="sm"
        />

        {error && <p className="text-sm text-(--color-rust)">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-(--color-line) pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="btn btn-ghost btn-sm"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="btn btn-copper btn-sm"
          >
            {busy && <Loader2 size={14} className="animate-spin" />}
            {category ? 'Guardar cambios' : 'Crear categoría'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
