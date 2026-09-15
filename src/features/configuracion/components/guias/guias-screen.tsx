'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, BookOpen, Plus } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import { useReorderableList } from '@/components/ui/use-reorderable-list'
import {
  deleteWebArticle,
  reorderWebArticles,
  setWebArticlePublished,
} from '@/features/configuracion/actions/web-articles-actions'
import type { WebArticlesData } from '@/features/configuracion/queries/web-articles'
import type { WebArticle } from '@/types/database'
import { ArticleFormModal } from './article-form-modal'
import { ArticleList } from './article-list'

export function GuiasScreen({ data }: { data: WebArticlesData }) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [articles, setArticles] = useState<WebArticle[]>(data.articles)
  const [modalArticle, setModalArticle] = useState<
    WebArticle | null | undefined
  >(undefined)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [savingOrder, setSavingOrder] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Tras cualquier mutación el padre Server Component vuelve a leer
  // `web_articles` y pasa un `data` fresco vía `router.refresh()`; este
  // componente no se remonta, así que hay que resincronizar el estado local
  // con esa lectura nueva. Ajustar el estado durante el render (en vez de en
  // un efecto) evita el re-render en cascada de `react-hooks/set-state-in-effect`.
  const [prevArticles, setPrevArticles] = useState(data.articles)
  if (data.articles !== prevArticles) {
    setPrevArticles(data.articles)
    setArticles(data.articles)
  }

  const { dragIndex, overIndex, onDragStart, onDragOver, onDrop, onDragEnd } =
    useReorderableList(setArticles)

  const orderChanged = articles.some((a, i) => a.id !== data.articles[i]?.id)

  if (data.loadError != null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Guías"
          subtitle="Guías del sitio público (public.web_articles)."
        />
        <EmptyState
          icon={<AlertTriangle size={28} />}
          title="No se pudo cargar el listado"
          description={data.loadError}
        />
      </div>
    )
  }

  async function handleTogglePublished(article: WebArticle) {
    if (!article.is_published) {
      const ok = await confirm(
        'Este texto va a aparecer tal cual en el sitio público. Confirmá que el dueño ya lo validó.',
        { title: 'Publicar guía', confirmLabel: 'Publicar' },
      )
      if (!ok) {
        return
      }
    }

    setBusyId(article.id)
    setError(null)
    const res = await setWebArticlePublished(article.id, !article.is_published)
    setBusyId(null)

    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleDelete(article: WebArticle) {
    const message = article.is_published
      ? `Se va a borrar la guía «${article.title}». Está publicada: su URL (/guias/${article.slug}) deja de existir. Esta acción no se puede deshacer.`
      : `Se va a borrar la guía «${article.title}». Esta acción no se puede deshacer.`

    const ok = await confirm(message, {
      title: 'Borrar guía',
      confirmLabel: 'Borrar',
    })
    if (!ok) {
      return
    }

    setBusyId(article.id)
    setError(null)
    const res = await deleteWebArticle(article.id)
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
    const res = await reorderWebArticles(articles.map((a) => a.id))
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
        title="Guías"
        subtitle="Guías del sitio público (public.web_articles). Publicar exige que el dueño haya validado el texto."
        action={
          <button
            type="button"
            className="btn btn-copper btn-sm"
            onClick={() => setModalArticle(null)}
          >
            <Plus size={14} />
            Nueva guía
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

      {articles.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={28} />}
          title="Todavía no hay guías cargadas"
          description="Creá la primera guía del sitio."
          action={
            <button
              type="button"
              className="btn btn-copper btn-sm"
              onClick={() => setModalArticle(null)}
            >
              <Plus size={14} />
              Nueva guía
            </button>
          }
        />
      ) : (
        <ArticleList
          articles={articles}
          authorsById={data.authorsById}
          categoriesById={data.categoriesById}
          busyId={busyId}
          dragIndex={dragIndex}
          overIndex={overIndex}
          onDragStart={onDragStart}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragEnd={onDragEnd}
          onEdit={setModalArticle}
          onTogglePublished={handleTogglePublished}
          onDelete={handleDelete}
        />
      )}

      {modalArticle !== undefined && (
        <ArticleFormModal
          article={modalArticle}
          authorOptions={data.authorOptions}
          authorsById={data.authorsById}
          categoryOptions={data.categoryOptions}
          categoriesById={data.categoriesById}
          onClose={() => setModalArticle(undefined)}
          onSaved={() => {
            setModalArticle(undefined)
            router.refresh()
          }}
        />
      )}

      {dialog}
    </div>
  )
}
