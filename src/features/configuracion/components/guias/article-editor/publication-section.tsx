'use client'

import Link from 'next/link'
import { Field } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import type {
  AuthorOption,
  CategoryOption,
} from '@/features/configuracion/queries/web-articles'

const CHIP_TEXT: Record<
  PublicationStatus,
  (publishedAt: string | null) => string
> = {
  nueva: () => 'Borrador · se guarda al confirmar',
  borrador: () => 'Borrador · nunca se publicó',
  despublicada: (at) => `Despublicada · se publicó el ${fmtDate(at)}`,
  publicada: (at) => `Publicada · desde ${fmtDate(at)}`,
}

interface PublicationSectionProps {
  status: PublicationStatus
  publishedAt: string | null
  onUnpublish: () => void
  unpublishing: boolean

  categoryId: string
  categoryOptions: CategoryOption[]
  /** La categoría elegida ya se jubiló (`guias-plan.md` §6 caso 3). */
  categoryIsRetired: boolean
  onCategoryChange: (value: string) => void

  authorId: string
  authorOptions: AuthorOption[]
  hasAnyAuthorOption: boolean
  /** El autor elegido dejó de ser perfil público (§6 caso 2b) — `null` si el
   * elegido sigue siendo válido. */
  authorStale: AuthorOption | null
  onAuthorChange: (value: string) => void

  onNavigateAway: (href: string) => void

  saving: boolean
}

/**
 * No hay segmentado Borrador/Publicada acá (decisión 1, `guias-plan.md` §0):
 * el estado es un chip de solo lectura + «Despublicar» debajo. Publicar de
 * verdad es el botón primario del encabezado (`article-form.tsx`), que ya
 * tiene el id de la guía — este link solo cubre la dirección opuesta, igual
 * que `guias-screen.tsx#handleTogglePublished` (sin confirm al despublicar,
 * el mismo criterio que el listado).
 */
export function PublicationSection({
  status,
  publishedAt,
  onUnpublish,
  unpublishing,
  categoryId,
  categoryOptions,
  categoryIsRetired,
  onCategoryChange,
  authorId,
  authorOptions,
  hasAnyAuthorOption,
  authorStale,
  onAuthorChange,
  onNavigateAway,
  saving,
}: PublicationSectionProps) {
  return (
    <section className="flex flex-col gap-3">
      <p className="label mb-0">Publicación</p>

      <div className="flex flex-col items-start gap-1.5">
        <span className={`badge ${status === 'publicada' ? 'badge-pine' : ''}`}>
          {CHIP_TEXT[status](publishedAt)}
        </span>
        {status === 'publicada' && (
          <button
            type="button"
            className="text-xs text-(--color-ink-soft) underline underline-offset-2 hover:text-(--color-ink)"
            onClick={onUnpublish}
            disabled={unpublishing}
          >
            Despublicar
          </button>
        )}
      </div>

      <Field label="Categoría">
        <select
          className="select h-11 lg:h-auto"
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
        {categoryIsRetired && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Jubilada: ya no se ofrece para guías nuevas; esta guía la conserva.
          </p>
        )}
        {categoryOptions.length === 0 && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            No hay ninguna categoría activa para elegir: todas están jubiladas.{' '}
            <Link
              href="/configuracion/sitio-web/guias/categorias"
              className="underline"
              onClick={(e) => {
                e.preventDefault()
                onNavigateAway('/configuracion/sitio-web/guias/categorias')
              }}
            >
              Reactivá una o creá una nueva
            </Link>{' '}
            desde Categorías.
          </p>
        )}
      </Field>

      <Field
        label="Firma (autor)"
        hint="Opcional. Quien se elija acá aparece con su nombre y foto arriba de la guía, junto a la fecha, en el sitio público."
      >
        <select
          className="select h-11 lg:h-auto"
          value={authorId}
          onChange={(e) => onAuthorChange(e.target.value)}
          disabled={saving}
        >
          <option value="">Sin firma</option>
          {authorOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.full_name}
            </option>
          ))}
        </select>
        {authorStale && (
          <p className="mt-1 text-xs text-(--color-rust-ink)">
            {authorStale.full_name} ya no es perfil público: elegí otra firma o
            «Sin firma» para poder guardar.
          </p>
        )}
        {!hasAnyAuthorOption && (
          <p className="mt-1 text-xs text-(--color-ink-faint)">
            Nadie tiene el perfil público activado todavía, así que no hay nadie
            para elegir acá.{' '}
            <Link
              href="/configuracion/equipo"
              className="underline"
              onClick={(e) => {
                e.preventDefault()
                onNavigateAway('/configuracion/equipo')
              }}
            >
              Activalo desde Equipo
            </Link>{' '}
            → abrí a la persona → «Perfil público del sitio».
          </p>
        )}
      </Field>
    </section>
  )
}
