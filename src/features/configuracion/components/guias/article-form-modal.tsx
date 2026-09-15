'use client'

import { useMemo, useState } from 'react'
import { Loader2, Wand2 } from 'lucide-react'
import { Modal } from '@/components/ui/modal'
import { Field } from '@/components/ui/ui'
import {
  createWebArticle,
  updateWebArticle,
} from '@/features/configuracion/actions/web-articles-actions'
import { computeReadingMinutes } from '@/features/configuracion/lib/web-articles-validation'
import { slugifyTitle } from '@/features/configuracion/lib/web-articles-slug'
import {
  uploadNewWebArticleCover,
  validateWebArticleCoverFile,
} from '@/features/configuracion/queries/web-article-cover.client'
import type {
  AuthorOption,
  CategoryOption,
} from '@/features/configuracion/queries/web-articles'
import type { WebArticle } from '@/types/database'

type CoverItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

export function ArticleFormModal({
  article,
  authorOptions,
  authorsById,
  categoryOptions,
  categoriesById,
  onClose,
  onSaved,
}: {
  /** `null` = alta. Con una fila, edición de esa fila. */
  article: WebArticle | null
  authorOptions: AuthorOption[]
  authorsById: Record<string, AuthorOption>
  categoryOptions: CategoryOption[]
  categoriesById: Record<string, CategoryOption>
  onClose: () => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState(article?.title ?? '')
  const [slug, setSlug] = useState(article?.slug ?? '')
  const [bodyHtml, setBodyHtml] = useState(article?.body_html ?? '')
  const [categoryId, setCategoryId] = useState(
    article?.category_id ?? categoryOptions[0]?.id ?? '',
  )
  const [excerpt, setExcerpt] = useState(article?.excerpt ?? '')
  const [seoTitle, setSeoTitle] = useState(article?.seo_title ?? '')
  const [seoDescription, setSeoDescription] = useState(
    article?.seo_description ?? '',
  )
  const [authorId, setAuthorId] = useState(article?.author_id ?? '')
  const [coverItem, setCoverItem] = useState<CoverItem | null>(
    article?.cover_url ? { kind: 'existing', url: article.cover_url } : null,
  )
  const [coverError, setCoverError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const slugLocked = article != null && article.published_at != null

  const effectiveAuthorOptions = useMemo(() => {
    if (
      article?.author_id != null &&
      !authorOptions.some((a) => a.id === article.author_id)
    ) {
      const stale = authorsById[article.author_id]
      if (stale) {
        return [
          ...authorOptions,
          {
            ...stale,
            full_name: `${stale.full_name} (ya no es perfil público)`,
          },
        ]
      }
    }
    return authorOptions
  }, [article, authorOptions, authorsById])

  const effectiveCategoryOptions = useMemo(() => {
    if (
      article?.category_id != null &&
      !categoryOptions.some((c) => c.id === article.category_id)
    ) {
      const stale = categoriesById[article.category_id]
      if (stale) {
        return [
          ...categoryOptions,
          { ...stale, label: `${stale.label} (jubilada)` },
        ]
      }
    }
    return categoryOptions
  }, [article, categoryOptions, categoriesById])

  const estimatedMinutes = useMemo(
    () => computeReadingMinutes(bodyHtml),
    [bodyHtml],
  )

  function onPickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    const invalid = validateWebArticleCoverFile(file)
    if (invalid) {
      setCoverError(invalid)
      return
    }
    setCoverError(null)
    setCoverItem((prev) => {
      if (prev?.kind === 'new') {
        URL.revokeObjectURL(prev.preview)
      }
      return { kind: 'new', file, preview: URL.createObjectURL(file) }
    })
  }

  function onRemoveCover() {
    setCoverError(null)
    setCoverItem((prev) => {
      if (prev?.kind === 'new') {
        URL.revokeObjectURL(prev.preview)
      }
      return null
    })
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    let coverUrl = ''
    if (coverItem?.kind === 'existing') {
      coverUrl = coverItem.url
    } else if (coverItem?.kind === 'new') {
      try {
        coverUrl = await uploadNewWebArticleCover(coverItem.file)
      } catch (uploadError) {
        setSaving(false)
        setError(
          uploadError instanceof Error
            ? uploadError.message
            : 'No se pudo subir la portada.',
        )
        return
      }
    }

    const formData = new FormData()
    formData.set('title', title)
    formData.set('slug', slug)
    formData.set('body_html', bodyHtml)
    formData.set('category_id', categoryId)
    formData.set('excerpt', excerpt)
    formData.set('seo_title', seoTitle)
    formData.set('seo_description', seoDescription)
    formData.set('author_id', authorId)
    formData.set('cover_url', coverUrl)

    const res = article
      ? await updateWebArticle(article.id, formData)
      : await createWebArticle(formData)

    setSaving(false)

    if (res.error) {
      setError(res.error)
      return
    }
    if (coverItem?.kind === 'new') {
      URL.revokeObjectURL(coverItem.preview)
    }
    onSaved()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={article ? 'Editar guía' : 'Nueva guía'}
      size="2xl"
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <Field label="Título">
          <input
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={saving}
            required
          />
        </Field>

        <Field
          label="Portada"
          hint="16:9, se comprime automáticamente. El sitio la recorta igual que la vista previa."
        >
          <div className="flex items-start gap-3">
            <div className="aspect-video w-48 flex-none overflow-hidden rounded-lg border border-(--color-line) bg-(--color-paper)">
              {coverItem ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={
                    coverItem.kind === 'new' ? coverItem.preview : coverItem.url
                  }
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-(--color-ink-faint)">
                  Sin portada
                </div>
              )}
            </div>
            <div className="flex flex-col items-start gap-2">
              <label className="btn btn-ghost btn-sm w-fit cursor-pointer">
                {coverItem ? 'Reemplazar' : 'Subir imagen'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={onPickCover}
                  disabled={saving}
                />
              </label>
              {coverItem && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm w-fit"
                  onClick={onRemoveCover}
                  disabled={saving}
                >
                  Quitar
                </button>
              )}
              {coverError && (
                <span className="text-xs text-(--color-rust)">
                  {coverError}
                </span>
              )}
            </div>
          </div>
        </Field>

        <Field
          label="Slug"
          hint={
            slugLocked
              ? 'Ya se publicó alguna vez: no se puede cambiar, cambiarlo rompería su URL.'
              : '/guias/<slug> — minúsculas, números y guiones simples.'
          }
        >
          <div className="flex gap-2">
            <input
              className="input"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              disabled={saving || slugLocked}
              required
            />
            {!slugLocked && (
              <button
                type="button"
                className="btn btn-ghost btn-sm flex-none"
                onClick={() => setSlug(slugifyTitle(title))}
                disabled={saving || title.trim() === ''}
                title="Sugerir desde el título"
              >
                <Wand2 size={14} />
              </button>
            )}
          </div>
        </Field>

        <Field label="Categoría">
          <select
            className="select"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            disabled={saving}
            required
          >
            {effectiveCategoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Autor"
          hint="Opcional. El sitio publica nombre y foto de quien se elija acá."
        >
          <select
            className="select"
            value={authorId}
            onChange={(e) => setAuthorId(e.target.value)}
            disabled={saving}
          >
            <option value="">Sin autor</option>
            {effectiveAuthorOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Bajada (excerpt)" hint="Opcional.">
          <textarea
            className="input"
            rows={2}
            value={excerpt}
            onChange={(e) => setExcerpt(e.target.value)}
            disabled={saving}
          />
        </Field>

        <div>
          <label className="label mb-1.5">Cuerpo (HTML)</label>
          <textarea
            className="input font-mono text-xs"
            rows={12}
            value={bodyHtml}
            onChange={(e) => setBodyHtml(e.target.value)}
            disabled={saving}
            required
          />
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            ≈ {estimatedMinutes} min de lectura estimados (se recalcula al
            guardar, no se tipea). Editor enriquecido pendiente: por ahora se
            guarda tal cual lo que se tipee acá, sin vista previa ni sanitizado.
          </p>
        </div>

        <Field
          label="SEO — título"
          hint="Opcional. Si queda vacío, el sitio usa el título de la guía."
        >
          <input
            className="input"
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
            disabled={saving}
          />
        </Field>

        <Field
          label="SEO — descripción"
          hint="Opcional. Si queda vacía, el sitio usa la bajada."
        >
          <textarea
            className="input"
            rows={2}
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
            disabled={saving}
          />
        </Field>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="btn btn-copper btn-sm"
            disabled={saving}
          >
            {saving && <Loader2 size={14} className="animate-spin" />}
            Guardar
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </button>
          {error && (
            <span className="text-sm text-(--color-rust)">{error}</span>
          )}
        </div>
      </form>
    </Modal>
  )
}
