import type { PublicationStatus } from '@/features/configuracion/lib/web-articles-editor'
import type { AuthorOption } from '@/features/configuracion/queries/web-articles'
import { fmtDate } from '@/lib/dates'
import { initials } from '@/lib/utils'

interface SitePageHeaderProps {
  categoryLabel: string
  title: string
  excerpt: string
  author: AuthorOption | null
  status: PublicationStatus
  publishedAt: string | null
  minutes: number
}

/**
 * Cabecera de la pestaña «Sitio»: el mismo orden que `CabeceraGuia` del
 * sitio público (categoría → `h1` → resumen → autor · fecha · minutos,
 * `elimportador-web/src/secciones/guias/cabecera-guia.tsx`), no el del
 * mockup, que pone la portada primero y el autor al pie (`guias-plan.md`
 * §4.a, tabla «Qué tan lejos queda del sitio real»).
 */
export function SitePageHeader({
  categoryLabel,
  title,
  excerpt,
  author,
  status,
  publishedAt,
  minutes,
}: SitePageHeaderProps) {
  const fecha =
    status === 'nueva' || status === 'borrador'
      ? 'la fecha se fija al publicar'
      : fmtDate(publishedAt)

  return (
    <div className="mb-8 flex flex-col gap-3 border-b border-(--color-line) pb-8">
      <p className="font-mono text-xs font-semibold tracking-wide text-(--color-copper-ink) uppercase">
        {categoryLabel}
      </p>
      <h1 className="text-[36px] leading-[1.14] font-bold tracking-tight text-(--color-ink)">
        {title.trim() === '' ? 'Guía sin título' : title}
      </h1>
      {excerpt.trim() !== '' && (
        <p className="max-w-prose text-lg leading-snug text-(--color-ink-soft)">
          {excerpt}
        </p>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        {author && (
          <div className="flex size-9 flex-none items-center justify-center overflow-hidden rounded-full bg-(--color-surface-3) text-xs font-semibold text-(--color-ink-soft)">
            {author.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={author.avatar_url}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              initials(author.full_name)
            )}
          </div>
        )}
        <p className="font-mono text-xs text-(--color-ink-faint)">
          {author ? `${author.full_name} · ` : ''}
          {fecha} · {minutes} min de lectura
        </p>
      </div>
    </div>
  )
}
