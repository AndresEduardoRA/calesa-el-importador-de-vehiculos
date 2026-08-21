/**
 * Helpers puros de texto enriquecido para `follow_ups.detail` (ver la
 * migración `20260821140000_follow_up_detail_format.sql`).
 *
 * Sin dependencias a propósito: los importan también componentes de cliente,
 * y `sanitize-html` no debe entrar en el bundle del browser. La sanitización
 * —la parte que sí necesita esa librería— vive en `./rich-text.server.ts` y
 * corre solo en las server actions: nunca se confía en el HTML del browser.
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c)
}

/**
 * Convierte texto plano a HTML para poder abrir en el editor un seguimiento
 * guardado con el formato viejo (`detail_format = 'text'`). Escapa todo, así
 * que un detalle legacy que contenga `<algo>` se conserva literal en vez de
 * interpretarse como etiqueta.
 */
export function plainTextToHtml(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '') {
    return ''
  }
  return trimmed
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('')
}

const HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
}

/**
 * Aplana HTML ya saneado a texto plano, para los previews que no renderizan
 * formato (hoy la tarjeta de recordatorio del dashboard, que además es
 * compartida con la agenda y con los seguimientos de vehículos).
 *
 * No es un sanitizador: asume que la entrada ya pasó por `sanitizeRichText` y
 * que el resultado se renderiza como hijo de React (que escapa).
 */
export function richTextToPlainText(html: string): string {
  return html
    .replace(/<\/(p|li|blockquote|ul|ol)>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&[a-z]+;|&#\d+;/gi, (e) => HTML_ENTITIES[e.toLowerCase()] ?? e)
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Tiptap emite `<p></p>` cuando el editor está vacío. Esto permite guardar
 * `null` en vez de un párrafo fantasma, igual que hacía el `<textarea>`.
 */
export function isRichTextEmpty(html: string): boolean {
  return richTextToPlainText(html) === ''
}
