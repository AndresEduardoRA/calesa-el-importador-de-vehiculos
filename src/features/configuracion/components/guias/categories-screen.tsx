'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, FolderOpen, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import {
  reorderWebArticleCategories,
  setWebArticleCategoryActive,
} from '@/features/configuracion/actions/web-article-categories-actions'
import type { WebArticleCategoriesData } from '@/features/configuracion/queries/web-article-categories'
import type { WebArticleCategory } from '@/types/database'
import { CategoryFormModal } from './category-form-modal'
import { CategoryList } from './category-list'

export function CategoriesScreen({ data }: { data: WebArticleCategoriesData }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [categories, setCategories] = useState<WebArticleCategory[]>(
    data.categories,
  )
  const [modalCategory, setModalCategory] = useState<
    WebArticleCategory | null | undefined
  >(undefined)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [savingOrder, setSavingOrder] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Mismo patrón que `GuiasScreen`/`PreguntasScreen`: el padre Server
  // Component vuelve a leer tras cada mutación y pasa un `data` fresco vía
  // `router.refresh()`; este componente no se remonta, así que hay que
  // resincronizar el estado local con esa lectura nueva durante el render
  // (no en un efecto, para no disparar `react-hooks/set-state-in-effect`).
  const [prevCategories, setPrevCategories] = useState(data.categories)
  if (data.categories !== prevCategories) {
    setPrevCategories(data.categories)
    setCategories(data.categories)
  }

  const { dragIndex, overIndex, onDragStart, onDragOver, onDrop, onDragEnd } =
    useReorderableList(setCategories)

  const orderChanged = categories.some(
    (c, i) => c.id !== data.categories[i]?.id,
  )

  if (data.loadError != null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Categorías de guías"
          subtitle="Catálogo de categorías (public.web_article_categories)."
        />
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title="No se pudo cargar el listado"
          description={data.loadError}
        />
      </div>
    )
  }

  async function handleToggleActive(category: WebArticleCategory) {
    if (category.is_active) {
      const usage = data.usageById[category.id]
      const message =
        usage && usage.total > 0
          ? `«${category.label}» la usan ${usage.total} guía${usage.total === 1 ? '' : 's'} (${usage.published} publicada${usage.published === 1 ? '' : 's'}). Jubilarla no las despublica ni les cambia la categoría — solo deja de ofrecerse para guías nuevas.`
          : `«${category.label}» no la usa ninguna guía todavía. Jubilarla la saca de la lista para guías nuevas.`
      const ok = await confirm(message, {
        title: 'Jubilar categoría',
        confirmLabel: 'Jubilar',
      })
      if (!ok) {
        return
      }
    }

    setBusyId(category.id)
    setError(null)
    const res = await setWebArticleCategoryActive(
      category.id,
      !category.is_active,
    )
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleSaveOrder() {
    setSavingOrder(true)
    setError(null)
    const res = await reorderWebArticleCategories(categories.map((c) => c.id))
    setSavingOrder(false)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categorías de guías"
        subtitle="Catálogo de categorías del sitio (public.web_article_categories). Renombrar una revalida el sitio; jubilarla no afecta a las guías que ya la usan."
        action={
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => setModalCategory(null)}
          >
            <Plus size={14} />
            Nueva categoría
          </button>
        }
      />

      {error && (
        <p className="rounded-lg border border-(--color-rust) bg-(--color-surface) px-4 py-3 text-sm text-(--color-rust-ink)">
          {error}
        </p>
      )}

      {orderChanged && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={handleSaveOrder}
            disabled={savingOrder}
          >
            Guardar orden
          </button>
          <span className="text-sm text-(--color-ink-faint)">
            El orden cambió y todavía no se guardó.
          </span>
        </div>
      )}

      {categories.length === 0 ? (
        <EmptyState
          icon={<FolderOpen size={28} />}
          title="Todavía no hay categorías cargadas"
          description="Creá la primera categoría para poder dar de alta una guía."
          action={
            <button
              type="button"
              className="btn btn-copper btn-sm"
              onClick={() => setModalCategory(null)}
            >
              <Plus size={14} />
              Nueva categoría
            </button>
          }
        />
      ) : (
        <CategoryList
          categories={categories}
          usageById={data.usageById}
          busyId={busyId}
          dragIndex={dragIndex}
          overIndex={overIndex}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          onEdit={setModalCategory}
          onToggleActive={handleToggleActive}
        />
      )}

      {modalCategory !== undefined && (
        <CategoryFormModal
          category={modalCategory}
          inUse={
            modalCategory != null &&
            (data.usageById[modalCategory.id]?.total ?? 0) > 0
          }
          onClose={() => setModalCategory(undefined)}
          onSaved={() => {
            setModalCategory(undefined)
            router.refresh()
          }}
        />
      )}

      {dialog}
    </div>
  )
}
