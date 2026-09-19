'use client'

import { Field } from '@/components/ui/ui'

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
 * Lienzo de escritura: título, bajada y cuerpo, mismo markup y
 * comportamiento que tenían en el formulario de una sola columna
 * (`guias-plan.md` §3.a). La escala de lectura del mockup (título como
 * `<textarea>` que crece, tipografía del cuerpo) es el commit 5; acá todavía
 * es el `<input>`/`<textarea>` de siempre.
 */
export function ArticleCanvas({
  title,
  onTitleChange,
  excerpt,
  onExcerptChange,
  saving,
  children,
}: ArticleCanvasProps) {
  return (
    <div className="mx-auto flex w-full max-w-190 flex-col gap-4 px-4 py-6 sm:px-6">
      <Field label="Título">
        <input
          className="input"
          value={title}
          onChange={(e) => onTitleChange(e.target.value)}
          disabled={saving}
          required
        />
      </Field>

      <Field label="Bajada (excerpt)" hint="Opcional.">
        <textarea
          className="input"
          rows={2}
          value={excerpt}
          onChange={(e) => onExcerptChange(e.target.value)}
          disabled={saving}
        />
      </Field>

      <div>
        <label className="label mb-1.5">Cuerpo</label>
        {children}
      </div>
    </div>
  )
}
