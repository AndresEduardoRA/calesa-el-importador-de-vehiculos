'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Plus, Trash2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { useConfirm } from '@/components/ui/use-confirm'
import { deleteCategory } from '@/features/cotizaciones/catalog-actions'
import type { CatalogCategory } from '@/types/database'
import { CatalogCategoryFormModal } from './catalog-category-form-modal'

/** z-index del modal: va encima de `CatalogVehicleModal`, que ya está anidado. */
const LIST_Z_INDEX = 10000
/** El formulario de alta/edición va encima de este listado. */
const FORM_Z_INDEX = LIST_Z_INDEX + 10
/** La confirmación de borrado va encima de todo lo anterior (3 capas en total). */
const CONFIRM_Z_INDEX = FORM_Z_INDEX + 10

/**
 * CRUD de categorías del catálogo (admin/owner). Esta modal es solo el
 * listado en grilla; alta/edición vive en `CatalogCategoryFormModal`, anidada
 * encima (ver su docstring). Se abre desde el ícono de configuración junto al
 * select de categoría del modal de vehículo, por lo que va anidada sobre él.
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
  const [formTarget, setFormTarget] = useState<CatalogCategory | 'new' | null>(
    null,
  )
  const [busyId, setBusyId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<{
    message: string
    hint: string | null
  } | null>(null)

  function openForm(target: CatalogCategory | 'new') {
    setDeleteError(null)
    setFormTarget(target)
  }

  async function remove(category: CatalogCategory) {
    const ok = await confirm(
      `¿Borrar la categoría «${category.name}»? Esta acción no se puede deshacer.`,
      {
        title: 'Borrar categoría',
        confirmLabel: 'Borrar',
        zIndex: CONFIRM_Z_INDEX,
      },
    )
    if (!ok) {
      return
    }
    setBusyId(category.id)
    setDeleteError(null)
    const res = await deleteCategory(category.id)
    setBusyId(null)
    if (res.error) {
      // La FK es RESTRICT: si tiene vehículos, no se borra (mensaje de la acción).
      setDeleteError({
        message: res.error,
        hint: 'Alternativa: desactívala para que deje de aparecer en el catálogo sin perder sus vehículos.',
      })
      return
    }
    toast.success('Categoría borrada')
    router.refresh()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Gestionar categorías"
      size="md"
      noPadding
      zIndex={LIST_Z_INDEX}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-(--color-line) p-4">
          <p className="text-sm text-(--color-ink-soft)">
            {categories.length === 1
              ? '1 categoría'
              : `${categories.length} categorías`}
          </p>
          <button
            type="button"
            onClick={() => openForm('new')}
            className="btn btn-copper btn-sm gap-1"
          >
            <Plus size={14} /> Nueva categoría
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {deleteError && (
            <p className="mb-3 text-sm text-(--color-rust)">
              {deleteError.message}
              <span className="mt-1 block text-xs text-(--color-ink-faint)">
                {deleteError.hint}
              </span>
            </p>
          )}

          {categories.length === 0 ? (
            <p className="py-10 text-center text-sm italic text-(--color-ink-faint)">
              Sin categorías. Crea la primera con «Nueva categoría» para poder
              dar de alta vehículos.
            </p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-2">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="group relative rounded-lg border border-(--color-line) p-2.5 pr-7"
                >
                  <button
                    type="button"
                    onClick={() => openForm(c)}
                    disabled={busyId === c.id}
                    title="Editar categoría"
                    className="block w-full min-w-0 text-left"
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="min-w-0 truncate text-sm font-medium"
                        title={c.name}
                      >
                        {c.name}
                      </span>
                      {!c.is_active && (
                        <span className="badge shrink-0 text-(--color-ink-faint)">
                          Inactiva
                        </span>
                      )}
                    </span>
                    <span
                      className="block truncate text-xs text-(--color-ink-faint)"
                      title={c.description ?? undefined}
                    >
                      {c.description || ' '}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(c)}
                    disabled={busyId === c.id}
                    title="Borrar categoría"
                    className="absolute top-1.5 right-1.5 rounded p-1 text-(--color-ink-faint) opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 hover:text-(--color-rust)"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 justify-end border-t border-(--color-line) p-4">
          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
          >
            Cerrar
          </button>
        </div>
      </div>

      <CatalogCategoryFormModal
        key={formTarget === 'new' ? 'new' : (formTarget?.id ?? 'closed')}
        open={formTarget !== null}
        onClose={() => setFormTarget(null)}
        category={formTarget !== 'new' ? formTarget : null}
        nextSortOrder={categories.length}
        zIndex={FORM_Z_INDEX}
      />

      {dialog}
    </Modal>
  )
}
