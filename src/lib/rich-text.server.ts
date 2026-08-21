import 'server-only'

import sanitizeHtml from 'sanitize-html'

/**
 * Sanitización de texto enriquecido para `follow_ups.detail` (ver la migración
 * `20260821140000_follow_up_detail_format.sql`).
 *
 * El editor es Tiptap (`@/components/ui/rich-text-editor`) y guarda HTML. La
 * autoridad sobre qué HTML es aceptable vive acá, y se aplica **en el
 * servidor** desde las server actions: nunca se confía en lo que manda el
 * browser.
 */

/**
 * Etiquetas permitidas. Está alineado 1:1 con los botones del editor — si se
 * agrega un botón, se agrega acá; si no, el formato se descarta al guardar.
 * Sin `img`/`iframe`/`style`/`class`/`on*` a propósito.
 */
const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'em',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'a',
  'blockquote',
  'code',
]

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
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

/** Limpia el HTML del editor dejando solo el allowlist de arriba. */
export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, SANITIZE_OPTIONS)
}
