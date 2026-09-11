import { micromark } from 'micromark'

/**
 * `web_articles.body_md` es el mismo Markdown que `elimportador-web` renderiza
 * en `src/shared/markdown.ts` — esta función tiene que llamar a `micromark`
 * exactamente igual (misma versión mayor, sin opciones) para que la vista
 * previa del CRM coincida con lo que el sitio va a mostrar de verdad.
 *
 * `micromark(markdown)` sin opciones deja `allowDangerousHtml` en su default
 * `false`: un `<script>` o un `onerror=` escritos a mano salen escapados
 * como texto, y el destino de un enlace `javascript:` sale vacío. No hay
 * extensión GFM instalada (ni acá ni en el sitio) — es CommonMark puro, así
 * que una tabla en sintaxis GFM no se convierte en `<table>`.
 */
export function renderArticleMarkdown(markdown: string): string {
  return micromark(markdown)
}
