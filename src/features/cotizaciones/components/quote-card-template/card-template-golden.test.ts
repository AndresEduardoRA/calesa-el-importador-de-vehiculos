import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { QuoteCard } from './quote-card'
import { buildChinaCardContext } from '@/features/cotizaciones/lib/card-context/china'
import { CHINA_CARD_TEMPLATE_V1 } from '@/features/cotizaciones/lib/card-templates/seed/china'
import type { CardContext } from '@/features/share/quote-card-definition'
import {
  buildCardTemplateFixtures,
  CHINA_FULL_SNAPSHOT,
} from './card-template-fixtures'
import golden from './card-template-golden.json'

function asCardContext(ctx: object): CardContext {
  return ctx as CardContext
}

/**
 * Golden file (docs/plantillas-cotizacion.md §7.3): reemplaza a
 * `card-template-parity.test.ts` desde que se borraron las tres tarjetas
 * legadas contra las que comparaba. Ya no prueba «es igual a lo de antes»
 * (no hay «antes» contra qué comparar) — prueba «no cambió desde que se
 * aprobó»: el HTML de cada fixture, commiteado en `card-template-golden.json`,
 * generado por `pnpm gen:card-template-golden` y REVISADO a mano antes de
 * commitear (un golden que congela un bug es peor que no tener test).
 *
 * La matriz de fixtures es la misma que tenía el test de paridad —
 * compartida con el generador en `card-template-fixtures.ts` para que no
 * puedan divergir.
 */
describe('card-template-golden: QuoteCard(SEED, context) no cambió sin querer', () => {
  const fixtures = buildCardTemplateFixtures()

  it.each(fixtures)('$label', ({ label, html }) => {
    expect(
      golden[label as keyof typeof golden],
      `falta "${label}" en card-template-golden.json — corré \`pnpm gen:card-template-golden\` y revisá el diff`,
    ).toBeDefined()
    expect(html).toBe(golden[label as keyof typeof golden])
  })

  it('fija la cantidad de fixtures — que nadie borre un caso sin darse cuenta', () => {
    expect(fixtures.length).toBe(73)
    expect(Object.keys(golden).length).toBe(73)
  })

  it('china: "primer grupo vacío" difiere a propósito del resto (docs/plantillas-cotizacion.md §3.3)', () => {
    // Sin nada en el primer grupo (paralelo · 1er pago), el 2do grupo
    // paralelo mantiene su banda literal `band: 'cream'` — no la recalcula
    // por posición como hacía la tarjeta legada (ver el bug real que este
    // comportamiento reemplaza, documentado en §3.3).
    const snapshot: Record<string, unknown> = {
      ...CHINA_FULL_SNAPSHOT,
      purchase_china: 0,
      export_docs: 0,
      transfer: 0,
    }
    const html = renderToStaticMarkup(
      QuoteCard({
        definition: CHINA_CARD_TEMPLATE_V1,
        context: asCardContext(
          buildChinaCardContext({
            date: 'Sunday, June 07, 2026',
            title: 'MOTO ELECTRICA XYZ',
            asesor: 'Diego Blanco',
            snapshot,
            customsDollar: 7.2,
          }),
        ),
      }),
    )
    expect(html).toContain('background:#FCE4D6')
  })
})
