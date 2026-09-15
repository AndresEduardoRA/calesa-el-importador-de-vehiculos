/**
 * Validación pura de `public.web_articles` — sin I/O, para que
 * `actions/web-articles-actions.ts` y su test compartan una sola definición
 * de las reglas.
 *
 * La base exige título no vacío (`web_articles_title_not_blank_chk`) y
 * `category_id` no nulo con FK a `web_article_categories` (reemplazó al
 * CHECK `web_articles_category_chk`, ver docs/DECISIONES.md 2026-09-15); acá
 * se agrega, por UX, que el cuerpo tampoco pueda quedar vacío y que se haya
 * elegido una categoría. Que el `category_id` elegido exista de verdad lo
 * garantiza la FK, no esta función: validar contra el catálogo real pediría
 * I/O, que este archivo a propósito no tiene. `excerpt`, `seo_title` y
 * `seo_description` en blanco se normalizan a `null`: el sitio hace
 * `seoTitulo ?? titulo`, y un `''` (a diferencia de `null`) dejaría la
 * página sin título.
 */

export interface WebArticleInput {
  title: string
  bodyHtml: string
  categoryId: string
  excerpt: string
  seoTitle: string
  seoDescription: string
}

export interface WebArticlePayload {
  title: string
  body_html: string
  category_id: string
  excerpt: string | null
  seo_title: string | null
  seo_description: string | null
  reading_minutes: number
}

export type WebArticleValidationResult =
  { ok: true; data: WebArticlePayload } | { ok: false; errors: string[] }

/** `''` o solo espacios → `null`; si no, el valor recortado. */
function normalize(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

const WORDS_PER_MINUTE = 200

/**
 * Estimación de minutos de lectura a partir del cuerpo — cuenta palabras
 * separadas por espacio, sin desarmar sintaxis. Hoy corre sobre el HTML
 * crudo tal cual lo tipea el dueño en el `<textarea>` temporal (cuenta
 * etiquetas como palabras): es una aproximación a propósito basta hasta que
 * el editor enriquecido llegue con una extracción de texto real
 * (`sanitizeArticleHtml()`, ver docs/DECISIONES.md 2026-09-15). Mantenerla
 * simple evita que la pantalla y el cálculo del servidor diverjan por un
 * caso raro de parseo.
 */
export function computeReadingMinutes(bodyHtml: string): number {
  const wordCount = bodyHtml.trim().split(/\s+/).filter(Boolean).length
  if (wordCount === 0) {
    return 1
  }
  return Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE))
}

export function validateWebArticleInput(
  input: WebArticleInput,
): WebArticleValidationResult {
  const errors: string[] = []

  const title = input.title.trim()
  if (title === '') {
    errors.push('El título no puede quedar vacío')
  }

  const bodyHtml = input.bodyHtml.trim()
  if (bodyHtml === '') {
    errors.push('El cuerpo no puede quedar vacío')
  }

  const categoryId = input.categoryId.trim()
  if (categoryId === '') {
    errors.push('La categoría es obligatoria')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      title,
      body_html: bodyHtml,
      category_id: categoryId,
      excerpt: normalize(input.excerpt),
      seo_title: normalize(input.seoTitle),
      seo_description: normalize(input.seoDescription),
      reading_minutes: computeReadingMinutes(bodyHtml),
    },
  }
}
