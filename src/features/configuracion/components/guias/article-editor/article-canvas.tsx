'use client'

import { useEffect, useRef } from 'react'
import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import type { AuthorOption } from '@/features/configuracion/queries/web-articles'
import type { CoverItem } from '../article-form'
import { SitePageHeader } from './site-page-header'

interface ArticleCanvasProps {
  mode: 'escribir' | 'sitio'
  title: string
  onTitleChange: (value: string) => void
  excerpt: string
  onExcerptChange: (value: string) => void
  saving: boolean
  /** El editor del cuerpo (`ArticleBodyEditor`, vía `next/dynamic`). */
  children: React.ReactNode

  categoryLabel: string
  author: AuthorOption | null
  status: PublicationStatus
  publishedAt: string | null
  minutes: number
  coverItem: CoverItem | null
  /** `true` con 0 palabras (`guias-plan.md` §6 caso 4) — solo cambia lo que
   * se ve en Sitio, donde si no se diría nada donde iría el cuerpo. */
  bodyEmpty: boolean
}

/**
 * Lienzo de escritura: título, bajada y cuerpo (`mode: 'escribir'`), o la
 * vista previa del sitio con el mismo cuerpo (`mode: 'sitio'`,
 * `guias-plan.md` §4.a). Sin cajas de formulario en Escribir — es un
 * documento, no una ficha: el título es un `<textarea>` que crece con el
 * contenido (mockup `:117`, `:312`, `:441`) y la bajada un texto corrido, los
 * dos con su nombre accesible en `aria-label` ya que no hay una etiqueta
 * visible (`guias-plan.md` §3.a).
 *
 * **Un solo árbol, con huecos condicionales** — no un `if`/`return` por
 * modo. Dos `return` con formas distintas cambiarían la posición de
 * `children` (`ArticleBodyEditor`) entre un render y el siguiente, y React
 * lo remontaría al cambiar de pestaña: el documento se vería igual (llega
 * `value` por props) pero el historial de deshacer de Tiptap arrancaría de
 * cero. Acá `children` vive siempre en el mismo índice del mismo `<div>`, y
 * cada hueco de alrededor (cabecera, portada, pie) resuelve a `false`/un
 * elemento sin mover esa posición (`guias-plan.md` §4.a).
 */
export function ArticleCanvas({
  mode,
  title,
  onTitleChange,
  excerpt,
  onExcerptChange,
  saving,
  children,
  categoryLabel,
  author,
  status,
  publishedAt,
  minutes,
  coverItem,
  bodyEmpty,
}: ArticleCanvasProps) {
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const isSite = mode === 'sitio'

  // Autosize: recalcula en cada cambio de `title` y al volver de Sitio (el
  // `<textarea>` del título si se remonta al cambiar de pestaña — a
  // diferencia del cuerpo, no le hace falta sobrevivir).
  useEffect(() => {
    const el = titleRef.current
    if (!el) {
      return
    }
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title, mode])

  return (
    <div
      className={
        isSite
          ? 'flex flex-1 flex-col gap-3 bg-(--color-paper-dim) px-4 py-6 sm:px-8 sm:py-10'
          : ''
      }
    >
      {isSite && (
        <p className="mx-auto w-full max-w-190 text-xs text-(--color-ink-faint)">
          Vista aproximada: mismo orden y mismos bloques que
          elimportadordevehiculos.com; la tipografía y los colores del sitio son
          otros.
        </p>
      )}

      <div
        className={
          isSite
            ? 'vista-sitio mx-auto w-full max-w-190 rounded-2xl p-6 shadow-theme-lg sm:p-10'
            : 'mx-auto flex w-full max-w-190 flex-col px-4 py-6 sm:px-6 sm:py-11'
        }
      >
        {isSite ? (
          <SitePageHeader
            categoryLabel={categoryLabel}
            title={title}
            excerpt={excerpt}
            author={author}
            status={status}
            publishedAt={publishedAt}
            minutes={minutes}
          />
        ) : (
          <>
            {/* `sr-only` y no solo `aria-label`: el nombre accesible vive en
                un `<label>` real (oculto visualmente, el mockup no dibuja
                uno) para que `article-form.test.tsx` siga ubicando el campo
                por su `<label>` — mismo selector desde el commit 4, sin
                volver a tocarlo (`guias-plan.md` §8.a). */}
            <label htmlFor="article-title" className="sr-only">
              Título
            </label>
            <textarea
              id="article-title"
              ref={titleRef}
              className="mb-3 w-full resize-none overflow-hidden bg-transparent p-0 text-[29px] leading-[1.14] font-bold tracking-tight text-(--color-ink) outline-none placeholder:text-(--color-ink-faint) sm:text-[38px]"
              rows={1}
              value={title}
              onChange={(e) => onTitleChange(e.target.value.replace(/\n/g, ''))}
              placeholder="Título de la guía"
              disabled={saving}
              required
            />

            <label htmlFor="article-excerpt" className="sr-only">
              Bajada
            </label>
            <textarea
              id="article-excerpt"
              className="mb-6 w-full resize-none bg-transparent p-0 text-lg leading-snug text-(--color-ink-soft) outline-none placeholder:text-(--color-ink-faint)"
              rows={2}
              value={excerpt}
              onChange={(e) => onExcerptChange(e.target.value)}
              placeholder="Bajada — la frase que aparece bajo el título en el sitio"
              disabled={saving}
            />
          </>
        )}

        {isSite &&
          (coverItem ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverItem.kind === 'new' ? coverItem.preview : coverItem.url}
              alt=""
              className="mb-8 aspect-video w-full rounded-xl object-cover"
            />
          ) : (
            // El sitio tampoco dibuja nada sin portada (`page.tsx:91`,
            // `guias-plan.md` §6 caso 1): esto no es un rayado de "portada
            // ausente" (eso es el placeholder del panel), es avisar que así
            // se va a ver.
            <p className="mb-8 text-xs text-(--color-ink-faint)">
              Sin portada: el sitio la publica sin imagen.
            </p>
          ))}

        {children}

        {isSite && bodyEmpty && (
          // El editor sigue montado (arriba, invisible: Placeholder no pinta
          // en modo lectura) para no perder su historial de deshacer al
          // volver a Escribir (`guias-plan.md` §4.a) — este aviso solo ocupa
          // el lugar donde iría el cuerpo.
          <p className="text-sm text-(--color-ink-faint)">
            Sin cuerpo: así no se puede guardar.
          </p>
        )}

        {isSite && (
          <div className="mt-10 border-t border-(--color-line) pt-6">
            <span
              aria-hidden="true"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-(--color-copper) px-6 text-sm font-semibold text-white"
            >
              Contactar asesor disponible
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
