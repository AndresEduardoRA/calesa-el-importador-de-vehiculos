import 'server-only'

import sanitizeHtml from 'sanitize-html'

/**
 * Sanitización de `web_articles.body_html` (ver `docs/DECISIONES.md`,
 * 2026-09-15 "Cuerpo de las guías: HTML sanitizado en origen...").
 *
 * El editor es Tiptap (`components/guias/article-body-editor.tsx`) y guarda
 * HTML. La autoridad sobre qué HTML es aceptable vive acá, y se aplica **en
 * el servidor** desde las server actions: nunca se confía en lo que manda el
 * browser. Archivo separado de `@/lib/rich-text.server.ts` a propósito —esa
 * allowlist es la de `follow_ups.detail`, alineada 1:1 con OTRO editor
 * (seguimientos); ampliarla para las guías le daría a los seguimientos un
 * formato que nadie pidió.
 */

/**
 * Etiquetas permitidas, alineadas 1:1 con los botones de
 * `article-body-editor.tsx`: títulos H2/H3, negrita, cita, listas, tabla y
 * enlaces — nada más. Sin `img`/`h1` a propósito (ver DECISIONES.md: el
 * `h1` de la página lo pone `CabeceraGuia`, y las imágenes intercaladas son
 * trabajo aparte, ver `docs/PLAN.md`). Sin `class` ni `style`: la tipografía
 * la manda `.cuerpo-guia`, no el portapapeles.
 *
 * Constante exportada y fijada por un test contra una lista literal (mismo
 * criterio que `test/sql-parity`): ampliarla tiene que ser un diff visible
 * en revisión, no un cambio que se cuela.
 */
export const ARTICLE_BODY_ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'h2',
  'h3',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
] as const

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ARTICLE_BODY_ALLOWED_TAGS],
  allowedAttributes: { a: ['href', 'target', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  // Un esquema no permitido (p. ej. `javascript:`) tira el href entero.
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      target: '_blank',
      rel: 'noopener noreferrer',
    }),
  },
}

/**
 * Etiquetas de bloque cuyo cierre separa palabras al aplanar a texto —si no,
 * "<p>Hola</p><p>Mundo</p>" da "HolaMundo". No hace falta que coincida con
 * ningún parser: a diferencia de extraer `src` de `<img>` (que si tiene que
 * ser UNA sola pasada del sanitizador, porque ahí una discrepancia es un
 * agujero de seguridad — ver DECISIONES.md), esto corre sobre el HTML QUE YA
 * SANITIZÓ `sanitizeHtml` arriba, no sobre la entrada cruda: como esa salida
 * está garantizada bien formada y acotada al allowlist de esta misma
 * constante, un regex determinista sobre ella no es un segundo lector de
 * HTML no confiable, y el peor caso de una discrepancia acá es un conteo de
 * palabras un poco corrido, no una fuga.
 */
const BLOCK_BOUNDARY_TAGS = /<\/(p|h2|h3|li|blockquote|tr|th|td)>|<br\s*\/?>/gi

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
}

function extractText(cleanHtml: string): string {
  return cleanHtml
    .replace(BLOCK_BOUNDARY_TAGS, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z]+;|&#\d+;/gi, (e) => HTML_ENTITIES[e.toLowerCase()] ?? e)
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Limpia el HTML del editor dejando solo el allowlist de arriba, y devuelve
 * además el texto plano del resultado —de un solo parseo, no de un segundo
 * lector— para `computeReadingMinutes()` y el chequeo de "cuerpo vacío"
 * (`web-articles-validation.ts`): el documento vacío de Tiptap es `<p></p>`,
 * que como cadena HTML no está vacío, pero cuyo texto sí lo está.
 *
 * `imagePaths` queda fuera de este shape a propósito: las guías todavía no
 * llevan imágenes intercaladas en el cuerpo (ver `docs/PLAN.md`).
 */
export function sanitizeArticleHtml(html: string): {
  html: string
  text: string
} {
  const clean = sanitizeHtml(html, SANITIZE_OPTIONS)
  return { html: clean, text: extractText(clean) }
}
