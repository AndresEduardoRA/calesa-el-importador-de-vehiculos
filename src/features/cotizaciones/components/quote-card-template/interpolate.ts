import type {
  CardContext,
  Lookup,
  QuoteCardDefinition,
  TextInterpolationFormat,
} from '@/features/share/quote-card-definition'
import { formatInlineValue } from './format'

const TOKEN_RE = /\{\{([a-zA-Z0-9_]+)(?:\|([a-zA-Z0-9]+))?\}\}/g

const TEXT_FORMATS: readonly TextInterpolationFormat[] = [
  'int',
  'pct0',
  'rate',
  'usd',
]

function isTextInterpolationFormat(v: string): v is TextInterpolationFormat {
  return (TEXT_FORMATS as readonly string[]).includes(v)
}

function resolveLookup(lookup: Lookup, context: CardContext): string {
  const byValue = context[lookup.by]
  if (byValue == null) {
    return lookup.default
  }
  return lookup.values[String(byValue)] ?? lookup.default
}

/**
 * Interpola `{{token}}` / `{{token|formato}}` dentro de un texto de plantilla
 * (docs/plantillas-cotizacion.md §3.1/§3.4). `token` se busca primero en
 * `definition.lookups` (gramática `{{lookupName}}`); si no coincide con
 * ningún lookup, se resuelve como variable del contexto. Una variable
 * ausente interpola cadena vacía — nunca lanza, nunca pinta `NaN` (§9.3).
 */
export function interpolateText(
  text: string,
  definition: QuoteCardDefinition,
  context: CardContext,
  hideCurrency: boolean,
): string {
  return text.replaceAll(
    TOKEN_RE,
    (_match, rawToken: string, rawFormat: string | undefined) => {
      const lookup = definition.lookups[rawToken]
      if (lookup) {
        return resolveLookup(lookup, context)
      }

      if (!(rawToken in context)) {
        return ''
      }
      const value = context[rawToken]

      if (rawFormat != null) {
        if (
          typeof value !== 'number' ||
          !isTextInterpolationFormat(rawFormat)
        ) {
          return ''
        }
        return formatInlineValue(value, rawFormat, hideCurrency)
      }

      return value == null ? '' : String(value)
    },
  )
}
