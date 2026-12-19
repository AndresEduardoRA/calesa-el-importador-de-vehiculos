import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type { CardTemplateSource } from '@/features/cotizaciones/lib/card-templates/card-template-source'

/**
 * Cuántas cotizaciones «vivas» protege publicar
 * (`docs/DECISIONES.md` › «Cotizaciones, fórmulas y tarjeta», decisión 5): para que un borrador sobre
 * una plantilla con cotizaciones emitidas no asuste ni engañe, el editor
 * necesita decir cuántas hay y cuántas de ésas van a seguir viéndose con la
 * publicada vigente si se emiten hoy.
 *
 * Dos `count: 'exact'` + `limit(0)` por origen, acotados por construcción (no
 * traen filas: es la forma recomendada, no la lista de ids de un `.in()` sin
 * cota — .claude/rules/datos.md, «Acotar una query de seguimiento»). Con el cliente que
 * respeta RLS (`createClient`, nunca `createAdminClient`): lo que cuenta es
 * lo que el admin puede leer, o sea sin la papelera (.claude/rules/datos.md, «capa de
 * datos»).
 */

export interface CardTemplateUsage {
  /** Cotizaciones vivas de este origen (sin papelera). */
  total: number
  /** De esas, las que salen con la publicada vigente si se emiten hoy: las
   *  clavadas a su id, más —si la publicada es la v1— las que tienen
   *  `card_template_version_id` nulo (`resolveCardTemplate` las resuelve a la
   *  v1, `card-template-versions.ts:121-126`). */
  onPublished: number
}

export async function getCardTemplateUsage(
  source: CardTemplateSource,
  published: { id: string; version: number | null },
): Promise<CardTemplateUsage> {
  const supabase = await createClient()

  const totalQuery = supabase
    .from('quotes')
    .select('id', { count: 'exact' })
    .limit(0)
    .eq('import_source', source)

  const onPublishedQuery =
    published.version === 1
      ? supabase
          .from('quotes')
          .select('id', { count: 'exact' })
          .limit(0)
          .eq('import_source', source)
          .or(
            `card_template_version_id.eq.${published.id},card_template_version_id.is.null`,
          )
      : supabase
          .from('quotes')
          .select('id', { count: 'exact' })
          .limit(0)
          .eq('import_source', source)
          .eq('card_template_version_id', published.id)

  const [
    { count: total, error: totalError },
    { count: onPublished, error: onPublishedError },
  ] = await Promise.all([totalQuery, onPublishedQuery])

  if (totalError) {
    console.error('getCardTemplateUsage: total —', totalError.message)
  }
  if (onPublishedError) {
    console.error(
      'getCardTemplateUsage: clavadas a la publicada —',
      onPublishedError.message,
    )
  }

  return { total: total ?? 0, onPublished: onPublished ?? 0 }
}
