'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, Wand2 } from 'lucide-react'
import { Field, PageHeader } from '@/components/ui/ui'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createWebArticle,
  updateWebArticle,
} from '@/features/configuracion/actions/web-articles-actions'
import { computeReadingMinutes } from '@/features/configuracion/lib/web-articles-validation'
import { slugifyTitle } from '@/features/configuracion/lib/web-articles-slug'
import {
  resolveWebArticleBodyImages,
  uploadNewWebArticleCover,
  validateWebArticleImageFile,
} from '@/features/configuracion/queries/web-article-cover.client'
import type {
  AuthorOption,
  CategoryOption,
} from '@/features/configuracion/queries/web-articles'
import type { WebArticle } from '@/types/database'

export const GUIAS_LIST_HREF = '/configuracion/sitio-web/guias'

// ProseMirror pesa: fuera del bundle inicial, se carga al montar la página.
const ArticleBodyEditor = dynamic(
  () => import('./article-body-editor').then((m) => m.ArticleBodyEditor),
  {
    ssr: false,
    loading: () => (
      <div className="h-40 animate-pulse rounded-lg bg-(--color-surface-2)" />
    ),
  },
)

type CoverItem =
  | { kind: 'existing'; url: string }
  | { kind: 'new'; file: File; preview: string }

interface ArticleFormProps {
  /** `null` = alta. Con una fila, edición de esa fila. */
  article: WebArticle | null
  authorOptions: AuthorOption[]
  authorsById: Record<string, AuthorOption>
  categoryOptions: CategoryOption[]
  categoriesById: Record<string, CategoryOption>
  returnTo: string | null
}

/**
 * Alta/edición de una guía, como página propia
 * (`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar`) — reemplaza a
 * `article-form-modal.tsx`, retirado. El editor visual necesita su propio
 * espacio (títulos, tabla) y el gate de admin/owner de una guía FINAL-ish
 * (publicada) tiene que resolverse antes de renderizar, mismo criterio que
 * `/cotizaciones/[id]/editar`.
 *
 * Todo el estado de abajo (`title`, `bodyHtml`, etc.) se siembra una sola
 * vez desde `article` vía `useState(article?.x ?? …)` — si dos guías
 * distintas llegaran a compartir la misma instancia de este componente (dos
 * navegaciones a `.../[id]/editar` sin que React lo desmonte de por medio),
 * la segunda se quedaría con el estado de la primera. Hoy React sí lo
 * desmonta en cada navegación de este repo, pero eso es un detalle de
 * implementación del router, no un contrato: `key={article?.id ?? 'new'}`
 * hace que la identidad de la guía sea explícita y fuerce el remount
 * incluso si esa casualidad cambiara.
 */
export function ArticleForm(props: ArticleFormProps) {
  return <ArticleFormFields key={props.article?.id ?? 'new'} {...props} />
}

function ArticleFormFields({
  article,
  authorOptions,
  authorsById,
  categoryOptions,
  categoriesById,
  returnTo,
}: ArticleFormProps) {
  const router = useRouter()
  const { confirm, dialog } = useConfirm()

  const [title, setTitle] = useState(article?.title ?? '')
  const [slug, setSlug] = useState(article?.slug ?? '')
  const [bodyHtml, setBodyHtml] = useState(article?.body_html ?? '')
  const [bodyText, setBodyText] = useState('')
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
  const [dirty, setDirty] = useState(false)

  // `blobUrl -> File original` de las imágenes que se fueron insertando en
  // el cuerpo (botón, pegado de archivo o de `data:` de Word) — las llena
  // `ArticleBodyEditor` a medida que se insertan; `resolveWebArticleBodyImages`
  // las sube recién acá, al confirmar. `useRef` porque no necesita re-render:
  // solo lo lee `onSubmit`.
  const pendingBodyImagesRef = useRef<Map<string, File>>(new Map())

  const slugLocked = article != null && article.published_at != null
  const destination = returnTo ?? GUIAS_LIST_HREF
  const touch = () => setDirty(true)

  // Cierre de pestaña, recarga o navegación externa con cambios sin
  // guardar. No cubre la navegación in-app (Next no expone un bloqueo de
  // router): por eso "Volver" y "Cancelar" repiten el chequeo a mano antes
  // de salir (`handleLeave`).
  useEffect(() => {
    if (!dirty) {
      return
    }
    function handler(e: BeforeUnloadEvent) {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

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
    () => computeReadingMinutes(bodyText),
    [bodyText],
  )

  async function handleLeave() {
    if (dirty) {
      const ok = await confirm(
        'Vas a perder los cambios sin guardar de esta guía.',
        { title: 'Salir sin guardar', confirmLabel: 'Salir' },
      )
      if (!ok) {
        return
      }
    }
    router.push(destination)
  }

  function onPickCover(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) {
      return
    }
    const invalid = validateWebArticleImageFile(file)
    if (invalid) {
      setCoverError(invalid)
      return
    }
    setCoverError(null)
    touch()
    setCoverItem((prev) => {
      if (prev?.kind === 'new') {
        URL.revokeObjectURL(prev.preview)
      }
      return { kind: 'new', file, preview: URL.createObjectURL(file) }
    })
  }

  function onRemoveCover() {
    setCoverError(null)
    touch()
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

    let resolvedBodyHtml = bodyHtml
    try {
      resolvedBodyHtml = await resolveWebArticleBodyImages(
        bodyHtml,
        pendingBodyImagesRef.current,
      )
    } catch (uploadError) {
      setSaving(false)
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : 'No se pudieron subir las imágenes del cuerpo.',
      )
      return
    }

    const formData = new FormData()
    formData.set('title', title)
    formData.set('slug', slug)
    formData.set('body_html', resolvedBodyHtml)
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
    for (const blobUrl of pendingBodyImagesRef.current.keys()) {
      URL.revokeObjectURL(blobUrl)
    }
    pendingBodyImagesRef.current.clear()
    setDirty(false)
    router.push(destination)
  }

  return (
    <div className="section space-y-6">
      <PageHeader
        kicker="Guías"
        title={article ? 'Editar guía' : 'Nueva guía'}
        action={
          <button
            type="button"
            onClick={handleLeave}
            className="btn btn-secondary btn-sm"
          >
            <ArrowLeft size={14} /> Volver
          </button>
        }
      />

      <form onSubmit={onSubmit} className="card space-y-4 p-6">
        <Field label="Título">
          <input
            className="input"
            value={title}
            onChange={(e) => {
              touch()
              setTitle(e.target.value)
            }}
            disabled={saving}
            required
          />
        </Field>

        <Field
          label="Portada"
          hint="16:9, se comprime automáticamente. El sitio la recorta igual que se ve acá."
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
              onChange={(e) => {
                touch()
                setSlug(e.target.value)
              }}
              disabled={saving || slugLocked}
              required
            />
            {!slugLocked && (
              <button
                type="button"
                className="btn btn-ghost btn-sm flex-none"
                onClick={() => {
                  touch()
                  setSlug(slugifyTitle(title))
                }}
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
            onChange={(e) => {
              touch()
              setCategoryId(e.target.value)
            }}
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
          label="Firma (autor)"
          hint="Opcional. Quien se elija acá aparece con su nombre y foto al pie de la guía, en el sitio público."
        >
          <select
            className="select"
            value={authorId}
            onChange={(e) => {
              touch()
              setAuthorId(e.target.value)
            }}
            disabled={saving}
          >
            <option value="">Sin autor</option>
            {effectiveAuthorOptions.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </select>
          {authorOptions.length === 0 && (
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              Nadie tiene el perfil público activado todavía, así que no hay
              nadie para elegir acá.{' '}
              <Link href="/configuracion/equipo" className="underline">
                Activalo desde Equipo
              </Link>{' '}
              → abrí a la persona → «Perfil público del sitio».
            </p>
          )}
        </Field>

        <Field label="Bajada (excerpt)" hint="Opcional.">
          <textarea
            className="input"
            rows={2}
            value={excerpt}
            onChange={(e) => {
              touch()
              setExcerpt(e.target.value)
            }}
            disabled={saving}
          />
        </Field>

        <div>
          <label className="label mb-1.5">Cuerpo</label>
          <ArticleBodyEditor
            value={bodyHtml}
            onChange={(html) => {
              touch()
              setBodyHtml(html)
            }}
            onTextChange={setBodyText}
            onRegisterPendingImage={(blobUrl, file) => {
              pendingBodyImagesRef.current.set(blobUrl, file)
            }}
            placeholder="Escribí la guía…"
            ariaLabel="Cuerpo de la guía"
          />
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            ≈ {estimatedMinutes} min de lectura estimados (se recalcula al
            guardar, no se tipea).
          </p>
        </div>

        <Field
          label="SEO — título"
          hint="Opcional. Si queda vacío, el sitio usa el título de la guía."
        >
          <input
            className="input"
            value={seoTitle}
            onChange={(e) => {
              touch()
              setSeoTitle(e.target.value)
            }}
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
            onChange={(e) => {
              touch()
              setSeoDescription(e.target.value)
            }}
            disabled={saving}
          />
        </Field>

        <div className="flex items-center gap-3 border-t border-(--color-line) pt-4">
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
            onClick={handleLeave}
            disabled={saving}
          >
            Cancelar
          </button>
          {error && (
            <span className="text-sm text-(--color-rust)">{error}</span>
          )}
        </div>
      </form>

      {dialog}
    </div>
  )
}
