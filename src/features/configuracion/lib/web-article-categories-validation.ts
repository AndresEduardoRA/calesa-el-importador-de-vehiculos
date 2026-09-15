/**
 * Validación pura de `public.web_article_categories` — sin I/O, para que
 * `actions/web-article-categories-actions.ts` y su test compartan una sola
 * definición de las reglas. Mismo criterio que
 * `web-articles-validation.ts`/`web-articles-slug.ts` para las guías.
 *
 * El formato de slug reusa `SLUG_FORMAT` de `web-articles-slug.ts` (misma
 * regla que exige la base para el slug de una guía) pero NO su lista de
 * `RESERVED_SLUGS`: esa lista es específica de la ruta `/guias/<slug>` del
 * sitio (el fallback que usa `generateStaticParams` cuando no hay guías
 * publicadas) y no tiene equivalente para categorías — el sitio hoy no tiene
 * ninguna ruta por categoría (ver `docs/DECISIONES.md`, 2026-09-15, "Catálogo
 * de categorías").
 */

import { SLUG_FORMAT } from './web-articles-slug'

export type CategorySlugValidationResult =
  { ok: true } | { ok: false; error: string }

export function validateCategorySlugFormat(
  slug: string,
): CategorySlugValidationResult {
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
  return { ok: true }
}

export function validateCategoryLabel(label: string): string | null {
  return label.trim() === '' ? 'La etiqueta no puede quedar vacía' : null
}

/**
 * Dos etiquetas visibles iguales (sin distinguir mayúsculas ni espacios al
 * borde) confunden al visitante del sitio y a quien arma una guía: no hay
 * ninguna otra pista para diferenciar "Costos" de "costos " en un `<select>`.
 * El slug ya tiene su propio `UNIQUE` en la base; la etiqueta no, así que este
 * chequeo es puramente de UX y vive acá (no en un `CHECK` de la tabla) porque
 * comparar "sin distinguir mayúsculas" es una regla de presentación, no de
 * integridad de datos.
 */
export function findDuplicateCategoryLabel<
  T extends { id: string; label: string },
>(existing: T[], label: string, excludeId: string | null): T | null {
  const normalized = label.trim().toLowerCase()
  return (
    existing.find(
      (c) => c.id !== excludeId && c.label.trim().toLowerCase() === normalized,
    ) ?? null
  )
}
