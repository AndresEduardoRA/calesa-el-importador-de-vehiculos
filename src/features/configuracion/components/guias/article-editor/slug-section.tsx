'use client'

import { useState } from 'react'
import { Wand2 } from 'lucide-react'
import { validateSlugFormat } from '@/features/configuracion/lib/web-articles-slug'

interface SlugSectionProps {
  slug: string
  slugLocked: boolean
  onSlugChange: (value: string) => void
  onSuggestSlug: () => void
  canSuggestSlug: boolean
  saving: boolean
}

/**
 * Bloqueado con la regla real —«se publicó alguna vez», no «está
 * publicada» (`slugLocked` llega calculado desde `article.published_at`,
 * `guias-plan.md` §4.c)—, no la del mockup. Libre: el campo guarda lo que se
 * tipea, crudo (a diferencia del mockup, que pasa `slugify` a cada tecla y
 * por eso no deja tipear un guion); el formato se avisa acá, al salir del
 * campo, con la misma función pura que usa la action — el servidor sigue
 * siendo quien decide, y la unicidad solo la sabe él.
 */
export function SlugSection({
  slug,
  slugLocked,
  onSlugChange,
  onSuggestSlug,
  canSuggestSlug,
  saving,
}: SlugSectionProps) {
  const [formatError, setFormatError] = useState<string | null>(null)

  function handleBlur() {
    if (slugLocked) {
      return
    }
    const result = validateSlugFormat(slug)
    setFormatError(result.ok ? null : result.error)
  }

  return (
    <section className="flex flex-col gap-2 border-t border-(--color-line) pt-4">
      <p className="label mb-0">Dirección</p>

      <div className="flex h-12 items-stretch overflow-hidden rounded-lg border border-(--color-line) bg-(--color-paper-soft) focus-within:border-(--color-copper) lg:h-auto">
        {/* `h-12` y no `h-11`: el borde de 1px arriba y abajo le come 2px al
            alto de contenido, y el `<input>` que se mide es el hijo
            estirado, no este `<div>` — medido, no estimado
            (`guias-plan.md` §7). */}
        <span className="flex flex-none items-center pl-2.5 font-mono text-xs text-(--color-ink-faint)">
          /guias/
        </span>
        <input
          className="min-w-0 flex-1 bg-transparent px-1 py-2 font-mono text-xs text-(--color-ink) outline-none disabled:text-(--color-ink-faint)"
          value={slug}
          onChange={(e) => {
            onSlugChange(e.target.value)
            if (formatError) {
              setFormatError(null)
            }
          }}
          onBlur={handleBlur}
          disabled={saving || slugLocked}
          required
        />
        {!slugLocked && (
          <button
            type="button"
            className="flex w-11 flex-none items-center justify-center border-l border-(--color-line) text-(--color-copper-ink) hover:bg-(--color-surface-2) lg:w-auto lg:px-2.5"
            onClick={onSuggestSlug}
            disabled={saving || !canSuggestSlug}
            title="Sugerir desde el título"
          >
            <span className="sr-only">Sugerir desde el título</span>
            <Wand2 size={13} aria-hidden />
          </button>
        )}
      </div>

      <p className="text-xs text-(--color-ink-faint)">
        {slugLocked
          ? 'Ya se publicó alguna vez: no se puede cambiar, cambiarlo rompería su URL.'
          : 'Minúsculas, números y guiones simples.'}
      </p>
      {formatError && (
        <p className="text-xs text-(--color-rust-ink)">{formatError}</p>
      )}
    </section>
  )
}
