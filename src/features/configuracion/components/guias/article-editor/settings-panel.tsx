'use client'

import Link from 'next/link'
import { Wand2 } from 'lucide-react'
import { Field } from '@/components/ui/ui'
import type {
  AuthorOption,
  CategoryOption,
} from '@/features/configuracion/queries/web-articles'
import type { CoverItem } from '../article-form'

interface SettingsPanelProps {
  saving: boolean

  coverItem: CoverItem | null
  coverError: string | null
  onPickCover: (e: React.ChangeEvent<HTMLInputElement>) => void
  onRemoveCover: () => void

  slug: string
  slugLocked: boolean
  onSlugChange: (value: string) => void
  onSuggestSlug: () => void
  canSuggestSlug: boolean

  categoryId: string
  categoryOptions: CategoryOption[]
  onCategoryChange: (value: string) => void

  authorId: string
  authorOptions: AuthorOption[]
  hasAnyAuthorOption: boolean
  onAuthorChange: (value: string) => void

  seoTitle: string
  onSeoTitleChange: (value: string) => void
  seoDescription: string
  onSeoDescriptionChange: (value: string) => void
}

/**
 * `<aside>` con los campos de hoy que no son título/bajada (Portada, Slug,
 * Categoría, Firma, SEO) — mismo markup, mismas props, mismas actions que
 * tenían en el formulario de una sola columna. Todavía no están partidos en
 * `cover-section.tsx`/`slug-section.tsx`/etc: ese split, más la sección
 * Publicación y el estado del archivo, es el commit 6 (`guias-plan.md` §8).
 * Por debajo de `lg` queda apilado debajo del lienzo — feo pero usable hasta
 * el commit 8.
 */
export function SettingsPanel({
  saving,
  coverItem,
  coverError,
  onPickCover,
  onRemoveCover,
  slug,
  slugLocked,
  onSlugChange,
  onSuggestSlug,
  canSuggestSlug,
  categoryId,
  categoryOptions,
  onCategoryChange,
  authorId,
  authorOptions,
  hasAnyAuthorOption,
  onAuthorChange,
  seoTitle,
  onSeoTitleChange,
  seoDescription,
  onSeoDescriptionChange,
}: SettingsPanelProps) {
  return (
    <aside className="flex w-full flex-none flex-col gap-4 border-t border-(--color-line) bg-(--color-surface) p-4 lg:w-80 lg:overflow-y-auto lg:border-t-0 lg:border-l">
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
              <span className="text-xs text-(--color-rust)">{coverError}</span>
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
            onChange={(e) => onSlugChange(e.target.value)}
            disabled={saving || slugLocked}
            required
          />
          {!slugLocked && (
            <button
              type="button"
              className="btn btn-ghost btn-sm flex-none"
              onClick={onSuggestSlug}
              disabled={saving || !canSuggestSlug}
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
          onChange={(e) => onCategoryChange(e.target.value)}
          disabled={saving}
          required
        >
          {categoryOptions.map((c) => (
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
          onChange={(e) => onAuthorChange(e.target.value)}
          disabled={saving}
        >
          <option value="">Sin autor</option>
          {authorOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.full_name}
            </option>
          ))}
        </select>
        {!hasAnyAuthorOption && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Nadie tiene el perfil público activado todavía, así que no hay nadie
            para elegir acá.{' '}
            <Link href="/configuracion/equipo" className="underline">
              Activalo desde Equipo
            </Link>{' '}
            → abrí a la persona → «Perfil público del sitio».
          </p>
        )}
      </Field>

      <Field
        label="SEO — título"
        hint="Opcional. Si queda vacío, el sitio usa el título de la guía."
      >
        <input
          className="input"
          value={seoTitle}
          onChange={(e) => onSeoTitleChange(e.target.value)}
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
          onChange={(e) => onSeoDescriptionChange(e.target.value)}
          disabled={saving}
        />
      </Field>
    </aside>
  )
}
