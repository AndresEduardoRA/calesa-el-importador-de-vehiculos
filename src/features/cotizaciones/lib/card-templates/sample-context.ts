import type { CardContext } from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

/**
 * §10 caso 8: un origen sin ninguna cotización todavía no tiene con qué
 * armar el lienzo — antes era un `EmptyState` sin tarjeta, "no hay qué
 * editar a mano". Esto arma un `CardContext` de muestra directamente del
 * catálogo de variables del origen (§4.2), sin tocar la base: dinero
 * 1.234, TC 9,60, porcentaje 4 %, textos con su propio rótulo, banderas en
 * `true` — valores parejos que alcanzan para ver la tarjeta completa
 * (nada en 0, nada ausente, así ninguna fila se oculta "por accidente" al
 * mostrar la muestra).
 */
export function buildSampleCardContext(
  variables: Record<string, CardVariableMeta>,
): CardContext {
  const out: CardContext = {}
  for (const [key, meta] of Object.entries(variables)) {
    switch (meta.kind) {
      case 'money':
        out[key] = 1234
        break
      case 'rate':
        out[key] = 9.6
        break
      case 'percent':
        out[key] = 4
        break
      case 'flag':
        out[key] = true
        break
      case 'text':
        out[key] = meta.label
        break
    }
  }
  return out
}
