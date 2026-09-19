'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createWebArticle,
  updateWebArticle,
} from '@/features/configuracion/actions/web-articles-actions'
import {
  computeReadingMinutes,
  countWords,
} from '@/features/configuracion/lib/web-articles-validation'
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
import {
  ArticleCanvas,
  EditorHeader,
  EditorStatusBar,
  SettingsPanel,
} from './article-editor'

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

export type CoverItem =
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
 * Alta/edición de una guía, a pantalla completa
 * (`/configuracion/sitio-web/guias/nueva` y `.../[id]/editar`, dentro del
 * route group `(editor)`). El editor visual necesita su propio espacio
 * (títulos, tabla) y el gate de admin/owner de una guía FINAL-ish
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

  const wordCount = useMemo(() => countWords(bodyText), [bodyText])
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
    <>
      <form
        onSubmit={onSubmit}
        className="flex h-dvh flex-col bg-(--color-paper)"
      >
        <EditorHeader title={title} saving={saving} onLeave={handleLeave} />

        {error && (
          <p
            role="alert"
            className="shrink-0 border-b border-(--color-line) bg-(--color-surface-2) px-4 py-2 text-sm text-(--color-rust)"
          >
            {error}
          </p>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col lg:overflow-y-auto">
            <ArticleCanvas
              title={title}
              onTitleChange={(value) => {
                touch()
                setTitle(value)
              }}
              excerpt={excerpt}
              onExcerptChange={(value) => {
                touch()
                setExcerpt(value)
              }}
              saving={saving}
            >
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
            </ArticleCanvas>
            <EditorStatusBar
              wordCount={wordCount}
              minutes={estimatedMinutes}
              slug={slug}
            />
          </div>

          <SettingsPanel
            saving={saving}
            coverItem={coverItem}
            coverError={coverError}
            onPickCover={onPickCover}
            onRemoveCover={onRemoveCover}
            slug={slug}
            slugLocked={slugLocked}
            onSlugChange={(value) => {
              touch()
              setSlug(value)
            }}
            onSuggestSlug={() => {
              touch()
              setSlug(slugifyTitle(title))
            }}
            canSuggestSlug={title.trim() !== ''}
            categoryId={categoryId}
            categoryOptions={effectiveCategoryOptions}
            onCategoryChange={(value) => {
              touch()
              setCategoryId(value)
            }}
            authorId={authorId}
            authorOptions={effectiveAuthorOptions}
            hasAnyAuthorOption={authorOptions.length > 0}
            onAuthorChange={(value) => {
              touch()
              setAuthorId(value)
            }}
            seoTitle={seoTitle}
            onSeoTitleChange={(value) => {
              touch()
              setSeoTitle(value)
            }}
            seoDescription={seoDescription}
            onSeoDescriptionChange={(value) => {
              touch()
              setSeoDescription(value)
            }}
          />
        </div>
      </form>

      {dialog}
    </>
  )
}
