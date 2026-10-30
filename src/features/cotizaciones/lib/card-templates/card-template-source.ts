import type { ImportSource } from '@/types/database'

/**
 * Los orígenes que tienen plantilla de tarjeta (`quote_card_template_versions`).
 *
 * Compra directa USA (`dealer`) todavía no tiene: su tarjeta, el export y
 * Compartir son la Parte B (docs/PLAN.md). Mientras tanto todo lo de plantillas
 * se tipa con este subconjunto, así no aparece un cuarto tab vacío en el editor
 * ni se busca una plantilla que no existe, y el día que dealer tenga la suya se
 * borra este `Exclude` y el compilador marca cada lugar que falta.
 */
export type CardTemplateSource = Exclude<ImportSource, 'dealer'>

export const CARD_TEMPLATE_SOURCES = [
  'usa',
  'china',
  'office',
] as const satisfies readonly CardTemplateSource[]

/** `true` si el origen (el `import_source` crudo de una fila) tiene plantilla. */
export function hasCardTemplate(source: string): source is CardTemplateSource {
  return (CARD_TEMPLATE_SOURCES as readonly string[]).includes(source)
}
