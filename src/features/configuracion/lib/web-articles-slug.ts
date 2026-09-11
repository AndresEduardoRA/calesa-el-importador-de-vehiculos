/**
 * Slug de `public.web_articles` — sin I/O, para que
 * `actions/web-articles-actions.ts` y su test compartan una sola definición.
 *
 * El formato replica `web_articles_slug_format_chk` de la base
 * (`^[a-z0-9]+(-[a-z0-9]+)*$`); la unicidad no es una regla pura (necesita
 * consultar la base) y se comprueba en la action.
 *
 * `sin-guias-publicadas` está reservado por el build del sitio público
 * (`elimportador-web/src/app/guias/[slug]/page.tsx`, `generateStaticParams`):
 * mientras `web_articles` esté vacía, el build inventa esa ruta falsa para no
 * violar la regla de Next de no poder devolver cero params. Usarla en una
 * guía real generaría un slug ambiguo con ese fallback.
 */

export const SLUG_FORMAT = /^[a-z0-9]+(-[a-z0-9]+)*$/

export const RESERVED_SLUGS = ['sin-guias-publicadas']

/** Sugerencia de slug a partir del título: sin acentos, en minúsculas, con
 * guiones simples — pensada para poblar el campo antes de que el usuario la
 * edite a mano, no para validar un slug ya tipeado. */
const COMBINING_DIACRITICS = /[\u0300-\u036f]/g

export function slugifyTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(COMBINING_DIACRITICS, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export type SlugValidationResult = { ok: true } | { ok: false; error: string }

export function validateSlugFormat(slug: string): SlugValidationResult {
  const trimmed = slug.trim()
  if (trimmed === '') {
    return { ok: false, error: 'El slug no puede quedar vacío' }
  }
  if (!SLUG_FORMAT.test(trimmed)) {
    return {
      ok: false,
      error:
        'El slug solo puede tener minúsculas, números y guiones simples (sin empezar ni terminar en guion)',
    }
  }
  if (RESERVED_SLUGS.includes(trimmed)) {
    return {
      ok: false,
      error: `"${trimmed}" es un slug reservado por el sitio público, no se puede usar`,
    }
  }
  return { ok: true }
}
