import type { ImportSource } from '@/types/database'

/**
 * Los orígenes que tienen plantilla de tarjeta (`quote_card_template_versions`):
 * los cuatro, desde que Compra directa USA (`dealer`) tiene la suya. Sigue
 * siendo un tipo aparte para que un origen nuevo del cotizador no entre al
 * editor de plantillas hasta que alguien le escriba su v1.
 */
export type CardTemplateSource = ImportSource

export const CARD_TEMPLATE_SOURCES = [
  'usa',
  'china',
  'office',
  'dealer',
] as const satisfies readonly CardTemplateSource[]

/** `true` si el origen (el `import_source` crudo de una fila) tiene plantilla. */
export function hasCardTemplate(source: string): source is CardTemplateSource {
  return (CARD_TEMPLATE_SOURCES as readonly string[]).includes(source)
}
