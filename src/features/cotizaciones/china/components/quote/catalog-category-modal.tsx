'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import { Modal } from '@/components/ui/modal'
import { Switch } from '@/components/ui/switch'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createCategory,
  updateCategory,
  deleteCategory,
} from '@/features/cotizaciones/catalog-actions'
import type { CatalogCategory } from '@/types/database'

/** z-index del modal: va encima de `CatalogVehicleModal`, que ya está anidado. */
const Z_INDEX = 10000

interface CategoryForm {
  /** `null` = creación. */
  id: string | null
  name: string
  description: string
  sort_order: string
  is_active: boolean
}

function emptyForm(sortOrder: number): CategoryForm {
  return {
    id: null,
    name: '',
    description: '',
    sort_order: String(sortOrder),
    is_active: true,
  }
}

function formFromCategory(c: CatalogCategory): CategoryForm {
  return {
    id: c.id,
    name: c.name,
    description: c.description ?? '',
    sort_order: String(c.sort_order),
    is_active: c.is_active,
  }
}

/**
 * CRUD de categorías del catálogo (admin/owner). Se abre desde el «+» junto al
 * select de categoría del modal de vehículo, por lo que va anidado sobre él.
 * Las mutaciones son las server actions de `catalog-actions`; la lista se
 * refresca con `router.refresh()` (la prop `categories` baja del server).
 */
export function CatalogCategoryModal({
  open,
  onClose,
  categories,
}: {
  open: boolean
  onClose: () => void
  categories: CatalogCategory[]
}) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()
  const [form, setForm] = useState<CategoryForm | null>(null)
  const [busy, setBusy] = useState(false)
  /** `hint` solo se rellena cuando sugerir «desactivar» tiene sentido (FK). */
  const [error, setError] = useState<{
    message: string
    hint: string | null
  } | null>(null)

  const set = <K extends keyof CategoryForm>(k: K, val: CategoryForm[K]) =>
    setForm((f) => (f ? { ...f, [k]: val } : f))

  async function save() {
    if (!form) {
      return
    }
    const name = form.name.trim()
    if (!name) {
      setError({ message: 'El nombre es obligatorio.', hint: null })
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
    const res = form.id
      ? await updateCategory(form.id, payload)
      : await createCategory(payload)
    setBusy(false)
    if (res.error) {
      setError({ message: res.error, hint: null })
      return
    }
    toast.success(form.id ? 'Categoría actualizada' : 'Categoría creada')
    setForm(null)
    router.refresh()
  }

  async function remove(category: CatalogCategory) {
    const ok = await confirm(
      `¿Borrar la categoría «${category.name}»? Esta acción no se puede deshacer.`,
      {
        title: 'Borrar categoría',
        confirmLabel: 'Borrar',
        zIndex: Z_INDEX + 1,
      },
    )
    if (!ok) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await deleteCategory(category.id)
    setBusy(false)
    if (res.error) {
      // La FK es RESTRICT: si tiene vehículos, no se borra (mensaje de la acción).
      setError({
        message: res.error,
        hint: 'Alternativa: desactívala para que deje de aparecer en el catálogo sin perder sus vehículos.',
      })
      return
    }
    toast.success('Categoría borrada')
    if (form?.id === category.id) {
      setForm(null)
    }
    router.refresh()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Gestionar categorías"
      size="md"
      zIndex={Z_INDEX}
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-(--color-ink-soft)">
            {categories.length === 1
              ? '1 categoría'
              : `${categories.length} categorías`}
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null)
              setForm(emptyForm(categories.length))
            }}
            className="btn btn-ghost btn-sm gap-1"
          >
            <Plus size={14} /> Nueva categoría
          </button>
        </div>

        {categories.length === 0 ? (
          <p className="py-6 text-center text-sm italic text-(--color-ink-faint)">
            Sin categorías. Crea la primera para poder dar de alta vehículos.
          </p>
        ) : (
          <ul className="divide-y divide-(--color-line) rounded-lg border border-(--color-line)">
            {categories.map((c) => (
              <li
                key={c.id}
                className="flex items-center gap-2 px-3 py-2.5 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate font-medium">
                    {c.name}
                    {!c.is_active && (
                      <span className="badge text-(--color-ink-faint)">
                        Inactiva
                      </span>
                    )}
                  </p>
                  {c.description && (
                    <p className="truncate text-xs text-(--color-ink-faint)">
                      {c.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setError(null)
                    setForm(formFromCategory(c))
                  }}
                  disabled={busy}
                  title="Editar categoría"
                  className="btn btn-ghost btn-sm"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => remove(c)}
                  disabled={busy}
                  title="Borrar categoría"
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                >
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {form && (
          <div className="space-y-4 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-4">
            <p className="kicker">
              {form.id ? 'Editar categoría' : 'Nueva categoría'}
            </p>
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
            <div className="flex gap-2">
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className="btn btn-copper btn-sm"
              >
                {busy && <Loader2 size={14} className="animate-spin" />}
                {form.id ? 'Guardar cambios' : 'Crear categoría'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(null)
                  setError(null)
                }}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-sm text-(--color-rust)">
            {error.message}
            {error.hint && (
              <span className="mt-1 block text-xs text-(--color-ink-faint)">
                {error.hint}
              </span>
            )}
          </p>
        )}

        <div className="flex justify-end border-t border-(--color-line) pt-4">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cerrar
          </button>
        </div>
      </div>

      {dialog}
    </Modal>
  )
}
