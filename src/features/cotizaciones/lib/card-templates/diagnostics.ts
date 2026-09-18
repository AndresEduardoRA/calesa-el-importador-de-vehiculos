import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

/**
 * Variables que la definición nombra y que NO están presentes en el contexto
 * de la cotización de referencia — se muestran en la vista previa del editor,
 * nunca al cliente (docs/plantillas-cotizacion.md §4.3, §9.3: el renderer ya
 * degrada solo a "—"/fila oculta; esto es sólo el diagnóstico para el admin).
 * Recorre el documento entero con la misma técnica de "juntar toda clave
 * `variable`" que usa el validador SQL con `jsonpath` — acá, recorrido JS.
 */
export function missingVariablesInPreview(
  definition: QuoteCardDefinition,
  context: CardContext,
): string[] {
  const referenced = new Set<string>()
  collectVariableRefs(definition, referenced)
  return [...referenced]
    .filter((v) => !(v in context))
    .toSorted((a, b) => a.localeCompare(b))
}

function collectVariableRefs(node: unknown, out: Set<string>): void {
  if (Array.isArray(node)) {
    node.forEach((n) => collectVariableRefs(n, out))
    return
  }
  if (node != null && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'variable' && typeof value === 'string') {
        out.add(value)
      } else {
        collectVariableRefs(value, out)
      }
    }
  }
}
