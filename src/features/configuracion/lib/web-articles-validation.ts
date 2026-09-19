/**
 * Validación pura de `public.web_articles` — sin I/O, para que
 * `actions/web-articles-actions.ts`, `components/guias/article-form.tsx` y su
 * test compartan una sola definición de las reglas.
 *
 * La base exige título no vacío (`web_articles_title_not_blank_chk`) y
 * `category_id` no nulo con FK a `web_article_categories`; acá se agrega, por
 * UX, que el cuerpo tampoco pueda quedar vacío y que se haya elegido una
 * categoría. Que el `category_id` elegido exista de verdad lo garantiza la
 * FK, no esta función.
 *
 * `bodyHtml`/`bodyText` llegan **ya sanitizados**: quien llama (la action)
 * corrió `sanitizeArticleHtml()` (`web-articles-html.server.ts`) antes de
 * invocar esto. Este archivo no importa ese sanitizador a propósito —
 * `sanitize-html` es server-only y este archivo lo importa también
 * `article-form.tsx` (cliente) para la estimación de lectura en vivo, que
 * corre sobre `editor.getText()`, no sobre HTML.
 *
 * `excerpt`, `seo_title` y `seo_description` en blanco se normalizan a
 * `null`: el sitio hace `seoTitulo ?? titulo`, y un `''` (a diferencia de
 * `null`) dejaría la página sin título.
 */

export interface WebArticleInput {
  title: string
  bodyHtml: string
  /** Texto plano del cuerpo, para el chequeo de vacío y los minutos de
   * lectura — nunca HTML (ver el comentario de arriba). */
  bodyText: string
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
 * Cuenta palabras separadas por espacio — la misma forma que devuelven tanto
 * `sanitizeArticleHtml(html).text` en el servidor como `editor.getText()` en
 * vivo en el cliente (`article-body-editor.tsx`), que separa los bloques con
 * `\n\n`.
 */
export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

/**
 * Estimación de minutos de lectura a partir del texto plano del cuerpo. La
 * llaman los dos lados con textos de origen distinto pero misma forma:
 * el servidor con `sanitizeArticleHtml(html).text` y el cliente con
 * `editor.getText()` en vivo mientras se tipea (`article-body-editor.tsx`) —
 * "misma idea, otro camino", nunca HTML crudo.
 */
export function computeReadingMinutes(text: string): number {
  const wordCount = countWords(text)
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
  const bodyText = input.bodyText.trim()
  if (bodyText === '') {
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
      reading_minutes: computeReadingMinutes(bodyText),
    },
  }
}
