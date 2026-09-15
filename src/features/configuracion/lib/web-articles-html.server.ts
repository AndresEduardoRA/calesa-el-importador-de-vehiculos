import 'server-only'

import sanitizeHtml from 'sanitize-html'
import {
  WEB_ARTICLE_COVER_BUCKET,
  webArticleCoverPathFromPublicUrl,
} from './web-article-cover-images'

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
 * `article-body-editor.tsx`: títulos H2/H3, negrita, cita, listas, tabla,
 * enlaces e imágenes — nada más. Sin `h1` a propósito (el `h1` de la página
 * lo pone `CabeceraGuia`). Sin `class` ni `style`: la tipografía la manda
 * `.cuerpo-guia`, no el portapapeles.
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
  'img',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
] as const

/**
 * Prefijo de URL pública que un `<img src>` tiene que tener para sobrevivir
 * el sanitizado — ver `isOwnBucketImagePath` abajo. Se arma con
 * `NEXT_PUBLIC_SUPABASE_URL` (host real), no con el marcador de path que usa
 * `webArticleCoverPathFromPublicUrl` para el refcount: ese marcador aparece
 * en cualquier posición de la URL sin mirar el host, que alcanza para
 * "¿a qué objeto se refiere esta URL de la propia base?" pero NO alcanza
 * como chequeo de seguridad — una URL ajena tipo
 * `https://evil.example/x?y=/storage/v1/object/public/web-articles/a.jpg`
 * lo pasaría igual. Acá el host sí importa: es la diferencia entre servir la
 * imagen propia y filtrar la IP del visitante a un tercero.
 */
function ownBucketImagePrefix(): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
  return `${base}/storage/v1/object/public/${WEB_ARTICLE_COVER_BUCKET}/`
}

/**
 * `null` si `src` no es una URL pública del propio bucket `web-articles`
 * (esquema no permitido → sanitize-html ya le vació `src`; dominio ajeno;
 * cadena vacía). Si lo es, el path del objeto (`{sha256}.{ext}`).
 */
function ownBucketImagePath(src: string): string | null {
  const prefix = ownBucketImagePrefix()
  if (!prefix.startsWith('http') || !src.startsWith(prefix)) {
    return null
  }
  return webArticleCoverPathFromPublicUrl(src)
}

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [...ARTICLE_BODY_ALLOWED_TAGS],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  // Un esquema no permitido (p. ej. `javascript:` o `data:`) tira el
  // atributo entero — así que un `<img src="data:...">` que se haya colado
  // sin pasar por la subida diferida del editor llega a `exclusiveFilter`
  // (abajo) ya sin `src`, y se descarta ahí por no apuntar al bucket.
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', {
      target: '_blank',
      rel: 'noopener noreferrer',
    }),
    // `width`/`height` los pone el editor (ya conoce el tamaño: acaba de
    // comprimir la imagen en el browser) y sobreviven por estar en
    // `allowedAttributes.img`; acá solo se agregan los dos que no dependen
    // de la imagen en sí.
    img: (tagName, attribs) => ({
      tagName,
      attribs: { ...attribs, loading: 'lazy', decoding: 'async' },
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
 * palabras un poco corrido, no una fuga. `<img>` entra igual que `<br>`: no
 * tiene cierre propio y no aporta texto, así que también separa.
 */
const BLOCK_BOUNDARY_TAGS =
  /<\/(p|h2|h3|li|blockquote|tr|th|td)>|<br\s*\/?>|<img\b[^>]*>/gi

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
 * `imagePaths` sale del mismo parseo: el path (`{sha256}.{ext}`) de cada
 * `<img src>` que sobrevivió el sanitizado (o sea, que apunta al propio
 * bucket `web-articles` — cualquier otro se descartó en `exclusiveFilter`).
 * Lo consume el refcount de huérfanos (`actions/web-articles-actions.ts`):
 * un objeto puede ser la portada de una guía y a la vez estar intercalado en
 * el cuerpo de otra, así que "qué imágenes usa este `body_html`" tiene que
 * salir de la misma pasada que decide qué `<img>` sobrevive, no de un
 * regex aparte que podría no coincidir con el sanitizador sobre qué es un
 * `<img src>` válido.
 */
export function sanitizeArticleHtml(html: string): {
  html: string
  text: string
  imagePaths: string[]
} {
  const imagePaths: string[] = []
  const clean = sanitizeHtml(html, {
    ...SANITIZE_OPTIONS,
    exclusiveFilter: (frame) => {
      if (frame.tag !== 'img') {
        return false
      }
      const path = ownBucketImagePath(frame.attribs.src ?? '')
      if (!path) {
        return true // no es una URL del propio bucket: se descarta la etiqueta entera.
      }
      imagePaths.push(path)
      return false
    },
  })
  return {
    html: clean,
    text: extractText(clean),
    imagePaths: [...new Set(imagePaths)],
  }
}
