'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { Copy, ExternalLink, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import {
  createWebArticle,
  deleteWebArticle,
  setWebArticlePublished,
  updateWebArticle,
} from '@/features/configuracion/actions/web-articles-actions'
import {
  computeReadingMinutes,
  countWords,
} from '@/features/configuracion/lib/web-articles-validation'
import { publicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import { slugifyTitle } from '@/features/configuracion/lib/web-articles-slug'
import { WEB_PUBLICA_URL } from '@/features/configuracion/lib/web-publica-url'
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
  type EditorMenuItem,
} from './article-editor'

/** Mismo texto/título/label que `guias-screen.tsx#handleTogglePublished`, la
 * dirección que ahí sí confirma. */
const PUBLISH_CONFIRM_MESSAGE =
  'Este texto va a aparecer tal cual en el sitio público. Confirmá que el dueño ya lo validó.'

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

/** Escribir/Sitio (`guias-plan.md` §4.a) — en `useState`, no en la URL: acá
 * nadie vuelve a un editor "en Sitio" (§9.6). */
export type EditorTab = 'escribir' | 'sitio'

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
  // Estado de despublicar/borrar — acciones aparte del `onSubmit` de siempre
  // (`setWebArticlePublished`/`deleteWebArticle`, no `createWebArticle`/
  // `updateWebArticle`), con su propio busy para no pisarse con `saving`.
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<EditorTab>('escribir')
  // Hoja inferior de Ajustes, solo por debajo de `lg` (`guias-plan.md` §7):
  // el `<aside>` de escritorio es `hidden lg:flex`, sin este estado.
  const [settingsOpen, setSettingsOpen] = useState(false)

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

  // Aviso inline antes de guardar (`guias-plan.md` §6 caso 2b): el autor
  // elegido ya no es un perfil público. `authorsById` trae también a los que
  // no son elegibles hoy (`getWebArticleFormOptions`), así que alcanza con
  // mirar si el id elegido sigue en `authorOptions` (los elegibles de hoy) —
  // no depende de `article`: sigue valiendo si se cambia de autor sin guardar.
  const authorStale =
    authorId !== '' && !authorOptions.some((a) => a.id === authorId)
      ? (authorsById[authorId] ?? null)
      : null

  // Hint bajo el select (§6 caso 3): la categoría elegida ya se jubiló.
  const categoryIsRetired =
    categoryId !== '' && !categoryOptions.some((c) => c.id === categoryId)

  const wordCount = useMemo(() => countWords(bodyText), [bodyText])
  const estimatedMinutes = useMemo(
    () => computeReadingMinutes(bodyText),
    [bodyText],
  )

  const status = publicationStatus(article)

  // Pestaña Sitio: espeja lo que el sitio público de verdad uniría, no lo
  // que ve quien edita — la etiqueta limpia de `categoriesById` (todas,
  // activas y jubiladas, `guias-plan.md` §6 caso 3) y el autor solo si sigue
  // en `authorOptions` (los perfiles públicos de hoy, no `effectiveAuthorOptions`,
  // que además incluye el que dejó de serlo — §4.a, fila "Autor").
  const siteCategoryLabel = categoriesById[categoryId]?.label ?? ''
  const siteAuthor = authorOptions.find((a) => a.id === authorId) ?? null

  // Sin confirm, igual que el listado para esta dirección (el confirm de
  // `guias-screen.tsx#handleTogglePublished` solo protege PUBLICAR, no
  // bajarla). `router.refresh()` y no navegar: el formulario no está sucio
  // en este momento, así que re-renderizar con props nuevas sin remontar es
  // seguro (`guias-plan.md` §4.g).
  async function handleUnpublish() {
    if (!article) {
      return
    }
    setBusy(true)
    setError(null)
    const res = await setWebArticlePublished(article.id, false)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  async function handleDelete() {
    if (!article) {
      return
    }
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
    setBusy(true)
    setError(null)
    const res = await deleteWebArticle(article.id)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    // Sin esto, `beforeunload` la interceptaría si quedó algo sin guardar.
    setDirty(false)
    router.push(destination)
  }

  async function handleCopyPublicUrl(publicUrl: string) {
    try {
      await navigator.clipboard.writeText(publicUrl)
      toast.success('URL copiada')
    } catch {
      toast.error('No se pudo copiar')
    }
  }

  // Regla de colapso del «⋯» (decisión 4, `guias-plan.md` §0): solo entran
  // acciones que ya existen en otro lado de la app. Copiar/abrir necesitan
  // la guía publicada Y la URL del sitio configurada (decisión 3); con menos
  // de dos ítems, `EditorMoreMenu` los muestra sueltos en vez de esconderlos.
  const menuItems: EditorMenuItem[] = []
  if (article) {
    if (article.is_published && WEB_PUBLICA_URL) {
      const publicUrl = `${WEB_PUBLICA_URL}/guias/${article.slug}`
      menuItems.push({
        key: 'copy',
        label: 'Copiar la URL pública',
        icon: <Copy size={14} />,
        onClick: () => handleCopyPublicUrl(publicUrl),
      })
      menuItems.push({
        key: 'open',
        label: 'Abrir en el sitio',
        icon: <ExternalLink size={14} />,
        href: publicUrl,
      })
    }
    menuItems.push({
      key: 'delete',
      label: 'Eliminar guía',
      icon: <Trash2 size={14} />,
      danger: true,
      onClick: handleDelete,
    })
  }

  // El primario es SIEMPRE el `onSubmit` de siempre (decisión 1,
  // `guias-plan.md` §0): nunca deja de poder guardar. En el alta la
  // etiqueta dice lo que de verdad pasa al confirmar: no hay id todavía
  // (`createWebArticle` no lo devuelve, §0 decisión 4), así que ahí guardar
  // SIEMPRE crea un borrador — «Guardar borrador», nunca «Publicar» (eso
  // mentiría). Una vez que la guía existe, guardar ADEMÁS publica cuando
  // todavía no está publicada (con el mismo confirm que el listado): ahí sí
  // «Publicar».
  const primaryLabel =
    article == null
      ? 'Guardar borrador'
      : status === 'publicada'
        ? 'Guardar cambios'
        : 'Publicar'

  // `href` opcional (`guias-plan.md` §6 caso 2): generaliza "Volver"/
  // "Cancelar" para que los enlaces del panel a Equipo y a Categorías pasen
  // por el mismo confirm de cambios sin guardar en vez de navegar directo.
  async function handleLeave(href?: string) {
    if (dirty) {
      const ok = await confirm(
        'Vas a perder los cambios sin guardar de esta guía.',
        { title: 'Salir sin guardar', confirmLabel: 'Salir' },
      )
      if (!ok) {
        return
      }
    }
    router.push(href ?? destination)
  }

  function handleCoverFile(file: File) {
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

    // Guardar publica además cuando la guía ya existe y todavía no está
    // publicada — el mismo confirm que el listado, antes de tocar nada.
    const willPublish = article != null && status !== 'publicada'
    if (willPublish) {
      const ok = await confirm(PUBLISH_CONFIRM_MESSAGE, {
        title: 'Publicar guía',
        confirmLabel: 'Publicar',
      })
      if (!ok) {
        return
      }
    }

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

    // `createWebArticle`/`updateWebArticle` viajan como server action: si la
    // red se cae justo acá, la promesa rechaza en vez de devolver `{error}` —
    // sin este `catch`, `saving` se quedaba en `true` para siempre y el
    // formulario no avisaba nada (`guias-plan.md` §6 caso 6).
    let res: { error?: string }
    try {
      res = article
        ? await updateWebArticle(article.id, formData)
        : await createWebArticle(formData)
    } catch {
      setSaving(false)
      setError('No se pudo guardar: revisá tu conexión e intentá de nuevo.')
      return
    }

    if (res.error) {
      setSaving(false)
      setError(res.error)
      return
    }

    if (willPublish && article) {
      try {
        const publishRes = await setWebArticlePublished(article.id, true)
        if (publishRes.error) {
          // El contenido ya se guardó bien: no se pierde nada, pero se avisa
          // en vez de navegar y tapar el error de la publicación.
          setSaving(false)
          setError(publishRes.error)
          return
        }
      } catch {
        setSaving(false)
        setError(
          'El contenido se guardó, pero no se pudo publicar: revisá tu conexión y volvé a intentar.',
        )
        return
      }
    }

    setSaving(false)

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

  // Un solo elemento, montado dos veces (`guias-plan.md` §7): en el
  // `<aside>` de escritorio y en la hoja inferior del teléfono — nunca las
  // dos visibles a la vez, las dos atadas al mismo estado por props, igual
  // que `panel` en `filter-shell.tsx` (`:128`, `:178`, `:306`).
  const settingsPanel = (
    <SettingsPanel
      saving={saving}
      status={status}
      publishedAt={article?.published_at ?? null}
      onUnpublish={handleUnpublish}
      unpublishing={busy}
      coverItem={coverItem}
      coverError={coverError}
      onCoverFile={handleCoverFile}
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
      categoryIsRetired={categoryIsRetired}
      onCategoryChange={(value) => {
        touch()
        setCategoryId(value)
      }}
      authorId={authorId}
      authorOptions={effectiveAuthorOptions}
      hasAnyAuthorOption={authorOptions.length > 0}
      authorStale={authorStale}
      onAuthorChange={(value) => {
        touch()
        setAuthorId(value)
      }}
      onNavigateAway={handleLeave}
      title={title}
      excerpt={excerpt}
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
      wordCount={wordCount}
      minutes={estimatedMinutes}
      updatedAt={article?.updated_at ?? null}
      isNew={article == null}
    />
  )

  return (
    <>
      <form
        onSubmit={onSubmit}
        className="flex h-dvh flex-col bg-(--color-paper)"
      >
        <EditorHeader
          title={title}
          status={status}
          saving={saving}
          error={error}
          dirty={dirty}
          isEditing={article != null}
          onLeave={handleLeave}
          menuItems={menuItems}
          tab={tab}
          onTabChange={setTab}
          onOpenSettings={() => setSettingsOpen(true)}
          primaryLabel={primaryLabel}
        />

        {error && (
          <p
            role="alert"
            className="shrink-0 border-b border-(--color-line) bg-(--color-surface-2) px-4 py-2 text-sm text-(--color-rust-ink)"
          >
            {error}
          </p>
        )}

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col lg:overflow-y-auto">
            <ArticleCanvas
              mode={tab}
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
              categoryLabel={siteCategoryLabel}
              author={siteAuthor}
              status={status}
              publishedAt={article?.published_at ?? null}
              minutes={estimatedMinutes}
              coverItem={coverItem}
              bodyEmpty={wordCount === 0}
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
                editable={tab === 'escribir'}
              />
            </ArticleCanvas>
            <EditorStatusBar
              wordCount={wordCount}
              minutes={estimatedMinutes}
              slug={slug}
            />
          </div>

          <aside className="hidden w-80 flex-none flex-col gap-4 overflow-y-auto border-l border-(--color-line) bg-(--color-surface) p-4 lg:flex">
            {settingsPanel}
          </aside>
        </div>
      </form>

      <Drawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Ajustes"
        side="bottom"
        handle
        footer={
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            className="btn btn-copper h-11 w-full"
          >
            Listo
          </button>
        }
      >
        {settingsPanel}
      </Drawer>

      {dialog}
    </>
  )
}
