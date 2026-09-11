/**
 * Validación pura de `public.web_articles` — sin I/O, para que
 * `actions/web-articles-actions.ts` y su test compartan una sola definición
 * de las reglas.
 *
 * La base solo exige título no vacío (`web_articles_title_not_blank_chk`) y
 * `category` dentro de `web_articles_category_chk`; acá se agrega, por UX,
 * que el cuerpo tampoco pueda quedar vacío. `excerpt`, `seo_title` y
 * `seo_description` en blanco se normalizan a `null`: el sitio hace
 * `seoTitulo ?? titulo`, y un `''` (a diferencia de `null`) dejaría la
 * página sin título.
 */

export const WEB_ARTICLE_CATEGORIES = [
  { value: 'guia', label: 'Guía' },
  { value: 'proceso', label: 'Proceso' },
  { value: 'costos', label: 'Costos' },
  { value: 'legal', label: 'Legal' },
  { value: 'noticia', label: 'Noticia' },
] as const

export type WebArticleCategory =
  (typeof WEB_ARTICLE_CATEGORIES)[number]['value']

function isWebArticleCategory(value: string): value is WebArticleCategory {
  return WEB_ARTICLE_CATEGORIES.some((c) => c.value === value)
}

export interface WebArticleInput {
  title: string
  bodyMd: string
  category: string
  excerpt: string
  seoTitle: string
  seoDescription: string
}

export interface WebArticlePayload {
  title: string
  body_md: string
  category: WebArticleCategory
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

/** Estimación de minutos de lectura a partir del cuerpo en Markdown — cuenta
 * palabras separadas por espacio, sin desarmar la sintaxis: es una
 * estimación, no una métrica exacta, y mantenerla simple evita que la
 * pantalla y el cálculo del servidor diverjan por un caso raro de parseo. */
export function computeReadingMinutes(bodyMd: string): number {
  const wordCount = bodyMd.trim().split(/\s+/).filter(Boolean).length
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

  const bodyMd = input.bodyMd.trim()
  if (bodyMd === '') {
    errors.push('El cuerpo no puede quedar vacío')
  }

  if (!isWebArticleCategory(input.category)) {
    errors.push('La categoría no es una de las permitidas')
  }

  if (errors.length > 0) {
    return { ok: false, errors }
  }

  return {
    ok: true,
    data: {
      title,
      body_md: bodyMd,
      category: input.category as WebArticleCategory,
      excerpt: normalize(input.excerpt),
      seo_title: normalize(input.seoTitle),
      seo_description: normalize(input.seoDescription),
      reading_minutes: computeReadingMinutes(bodyMd),
    },
  }
}
