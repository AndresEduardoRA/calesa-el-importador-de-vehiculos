import type {
  CardContext,
  HideRule,
} from '@/features/share/quote-card-definition'

/**
 * `HideRule[]` se evalúa con OR: "ocultar si alguno se cumple"
 * (docs/plantillas-cotizacion.md §3.1). Sin reglas ⇒ nunca se oculta (una fila
 * puramente de texto, como "TOTAL BOLIVIANOS:" en Oficina, es válida sin
 * `hideWhen`).
 *
 * `zero`/`flagFalse` tratan una variable AUSENTE igual que "vale 0" / "vale
 * false" para decidir si ocultar (docs/plantillas-cotizacion.md §4.3): es lo
 * que hace invisible, para una cotización China anterior a
 * `deconsolidation`/`land_transport`, la migración que agregó esas filas.
 */
export function shouldHideRow(
  rules: HideRule[] | undefined,
  context: CardContext,
): boolean {
  if (!rules || rules.length === 0) {
    return false
  }
  return rules.some((rule) => evaluateHideRule(rule, context))
}

function evaluateHideRule(rule: HideRule, context: CardContext): boolean {
  switch (rule.kind) {
    case 'zero': {
      const v = context[rule.variable]
      return typeof v !== 'number' || v === 0
    }
    case 'absent':
      return !(rule.variable in context)
    case 'flagFalse': {
      const v = context[rule.variable]
      return v !== true
    }
    case 'flagTrue': {
      const v = context[rule.variable]
      return v === true
    }
  }
}
