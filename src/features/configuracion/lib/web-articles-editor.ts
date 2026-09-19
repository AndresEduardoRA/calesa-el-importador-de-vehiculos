/**
 * Reglas puras del editor de guías a pantalla completa — sin I/O, para que
 * el editor y su test compartan una sola fuente de verdad sobre el estado
 * de publicación y sobre lo que Google recibe en el resultado de búsqueda.
 *
 * `serpTitle`/`serpDescription`/`SITE_TITLE_SUFFIX` espejan
 * `elimportador-web/src/app/guias/[slug]/page.tsx:34-35` y el `template` de
 * `elimportador-web/src/app/layout.tsx:32`. Ningún test de este repo puede
 * leer ese archivo (son dos repos), así que esta paridad es de papel: si el
 * otro repo cambia esas líneas, hay que actualizar esto a mano.
 */

export interface ArticlePublicationInfo {
  is_published: boolean
  published_at: string | null
}

export type PublicationStatus =
  'nueva' | 'borrador' | 'despublicada' | 'publicada'

/** `null` = alta, todavía no existe la fila. */
export function publicationStatus(
  article: ArticlePublicationInfo | null,
): PublicationStatus {
  if (article == null) {
    return 'nueva'
  }
  if (article.is_published) {
    return 'publicada'
  }
  return article.published_at == null ? 'borrador' : 'despublicada'
}

/**
 * Sufijo que el sitio agrega vía la plantilla del `<title>`
 * (`elimportador-web/src/app/layout.tsx:32`,
 * `template: '%s · El Importador de vehículos'`). El contador del título SEO
 * no lo cuenta: no lo controla quien escribe la guía.
 */
export const SITE_TITLE_SUFFIX = ' · El Importador de vehículos'

/**
 * Título que Google recibe, tal como lo arma el sitio
 * (`elimportador-web/src/app/guias/[slug]/page.tsx:34`:
 * `title: guia.seoTitulo ?? guia.titulo`, dentro de la plantilla de arriba).
 */
export function serpTitle(title: string, seoTitle: string): string {
  const guideTitle = seoTitle.trim() || title.trim()
  return `${guideTitle}${SITE_TITLE_SUFFIX}`
}

const SERP_DESCRIPTION_CUTOFF = 155

/**
 * Descripción que Google recibe (`page.tsx:35`:
 * `description: guia.seoDescripcion ?? guia.resumen ?? undefined`), cortada
 * al largo en el que Google la corta. `null` cuando faltan las dos: ahí el
 * sitio no emite descripción y Google elige un fragmento del cuerpo.
 */
export function serpDescription(
  excerpt: string,
  seoDescription: string,
): string | null {
  const value = seoDescription.trim() || excerpt.trim()
  if (value === '') {
    return null
  }
  return value.length > SERP_DESCRIPTION_CUTOFF
    ? `${value.slice(0, SERP_DESCRIPTION_CUTOFF)}…`
    : value
}

export type SeoLengthTone = 'default' | 'warning' | 'danger'

const SEO_LENGTH_WARNING_RATIO = 0.85

/** Color del contador de un campo SEO (título contra 60, descripción contra 158). */
export function seoLengthTone(length: number, max: number): SeoLengthTone {
  if (length > max) {
    return 'danger'
  }
  return length >= max * SEO_LENGTH_WARNING_RATIO ? 'warning' : 'default'
}
