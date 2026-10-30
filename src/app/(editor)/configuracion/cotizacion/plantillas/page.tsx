import { requireRole } from '@/features/auth/lib/auth'
import { CardTemplatesAdmin } from '@/features/cotizaciones/components/card-templates'
import {
  saveCardTemplateDraft,
  publishCardTemplateDraft,
  loadCardTemplateVersionIntoDraft,
  discardCardTemplateDraft,
} from '@/features/configuracion/actions/card-template-actions'
import { getCardTemplateVersionHistory } from '@/features/cotizaciones/queries/card-template-version-history'
import {
  getCardTemplateUsage,
  type CardTemplateUsage,
} from '@/features/cotizaciones/queries/card-template-usage'
import {
  getPreviewQuote,
  previewContextOf,
} from '@/features/cotizaciones/lib/card-templates/preview-quote'
import { buildSampleCardContext } from '@/features/cotizaciones/lib/card-templates/sample-context'
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'
import { DEALER_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/dealer'
import type { CardContext } from '@/features/share/quote-card-definition'
import {
  CARD_TEMPLATE_SOURCES,
  type CardTemplateSource,
} from '@/features/cotizaciones/lib/card-templates/card-template-source'

export const dynamic = 'force-dynamic'

const VARIABLES_BY_SOURCE = {
  usa: USA_CARD_VARIABLES,
  china: CHINA_CARD_VARIABLES,
  office: OFFICE_CARD_VARIABLES,
  dealer: DEALER_CARD_VARIABLES,
}

/**
 * El editor de plantillas de tarjeta, pantalla completa (docs/rediseno/
 * plantillas-tarjeta-plan.md, commit 6 de §14, §3.d): se manipula
 * directamente sobre la tarjeta, con un inspector contextual — reemplaza a
 * la pantalla de ocho paneles que vivía en
 * `(dashboard)/configuracion/cotizacion/plantillas`. La URL pública
 * (`/configuracion/cotizacion/plantillas`) no cambia; el route group
 * `(editor)` es sólo el layout (pantalla completa, sin sidebar/topbar).
 */
export default async function CardTemplatesPage() {
  await requireRole('admin', 'owner')

  // Por origen y en el orden de `CARD_TEMPLATE_SOURCES`: un origen nuevo entra
  // solo, sin repetir el bloque por cada uno.
  const perSource = await Promise.all(
    CARD_TEMPLATE_SOURCES.map(async (source) => {
      const [versions, quote] = await Promise.all([
        getCardTemplateVersionHistory(source),
        getPreviewQuote(source),
      ])
      return { source, versions, quote }
    }),
  )
  const history = Object.fromEntries(
    perSource.map((p) => [p.source, p.versions]),
  ) as Record<CardTemplateSource, (typeof perSource)[number]['versions']>

  // §10 caso 8: un origen sin ninguna cotización todavía cae a una muestra
  // armada del catálogo de variables (§4.2), no a un `EmptyState` sin
  // tarjeta — `previewIsSample` es lo que distingue una de otra en pantalla.
  const previewContexts = Object.fromEntries(
    perSource.map((p) => [
      p.source,
      p.quote
        ? previewContextOf(p.quote)
        : buildSampleCardContext(VARIABLES_BY_SOURCE[p.source]),
    ]),
  ) as Record<CardTemplateSource, CardContext>
  const previewIsSample = Object.fromEntries(
    perSource.map((p) => [p.source, !p.quote]),
  ) as Record<CardTemplateSource, boolean>

  // Decisión 5, §7.b: sólo tiene sentido contar cuando hay una publicada —
  // sin ella no hay nada que "proteger" al publicar (origen recién creado).
  const EMPTY_USAGE: CardTemplateUsage = { total: 0, onPublished: 0 }
  const usageEntries = await Promise.all(
    (Object.keys(history) as CardTemplateSource[]).map(async (source) => {
      const published = history[source].find((r) => r.status === 'published')
      const usage = published
        ? await getCardTemplateUsage(source, {
            id: published.id,
            version: published.version,
          })
        : EMPTY_USAGE
      return [source, usage] as const
    }),
  )
  const usageBySource = Object.fromEntries(usageEntries) as Record<
    CardTemplateSource,
    CardTemplateUsage
  >

  return (
    <CardTemplatesAdmin
      history={history}
      previewContexts={previewContexts}
      previewIsSample={previewIsSample}
      usageBySource={usageBySource}
      variablesBySource={VARIABLES_BY_SOURCE}
      onSaveDraft={saveCardTemplateDraft}
      onPublish={publishCardTemplateDraft}
      onLoadIntoDraft={loadCardTemplateVersionIntoDraft}
      onDiscardDraft={discardCardTemplateDraft}
    />
  )
}
