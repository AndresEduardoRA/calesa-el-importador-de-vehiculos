'use client'

import { useEffect, useRef } from 'react'

interface ArticleCanvasProps {
  title: string
  onTitleChange: (value: string) => void
  excerpt: string
  onExcerptChange: (value: string) => void
  saving: boolean
  /** El editor del cuerpo (`ArticleBodyEditor`, vía `next/dynamic`). */
  children: React.ReactNode
}

/**
 * Lienzo de escritura: título, bajada y cuerpo. Sin cajas de formulario
 * (`Field`/`.input`) — es un documento, no una ficha: el título es un
 * `<textarea>` que crece con el contenido (mockup `:117`, `:312`, `:441`) y
 * la bajada un texto corrido, los dos con su nombre accesible en
 * `aria-label` ya que no hay una etiqueta visible (`guias-plan.md` §3.a).
 */
export function ArticleCanvas({
  title,
  onTitleChange,
  excerpt,
  onExcerptChange,
  saving,
  children,
}: ArticleCanvasProps) {
  const titleRef = useRef<HTMLTextAreaElement>(null)

  // Autosize: recalcula en cada cambio de `title`, incluido el primer render
  // (una guía existente puede abrir con un título de varias líneas).
  useEffect(() => {
    const el = titleRef.current
    if (!el) {
      return
    }
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])

  return (
    <div className="mx-auto flex w-full max-w-190 flex-col px-4 py-6 sm:px-6 sm:py-11">
      {/* `sr-only` y no solo `aria-label`: el nombre accesible vive en un
          `<label>` real (oculto visualmente, el mockup no dibuja uno) para
          que `article-form.test.tsx` siga ubicando el campo por su
          `<label>` — mismo selector desde el commit 4, sin volver a
          tocarlo (`guias-plan.md` §8.a). */}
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

      {children}
    </div>
  )
}
