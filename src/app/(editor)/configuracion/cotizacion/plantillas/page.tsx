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
import { CHINA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/china'
import { USA_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/usa'
import { OFFICE_CARD_VARIABLES } from '@/features/cotizaciones/lib/card-variables/office'
import type { CardContext } from '@/features/share/quote-card-definition'
import type { ImportSource } from '@/types/database'

export const dynamic = 'force-dynamic'

const VARIABLES_BY_SOURCE = {
  usa: USA_CARD_VARIABLES,
  china: CHINA_CARD_VARIABLES,
  office: OFFICE_CARD_VARIABLES,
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

  const [usaHistory, chinaHistory, officeHistory] = await Promise.all([
    getCardTemplateVersionHistory('usa'),
    getCardTemplateVersionHistory('china'),
    getCardTemplateVersionHistory('office'),
  ])
  const history: Record<ImportSource, typeof usaHistory> = {
    usa: usaHistory,
    china: chinaHistory,
    office: officeHistory,
  }
  const [usaQuote, chinaQuote, officeQuote] = await Promise.all([
    getPreviewQuote('usa'),
    getPreviewQuote('china'),
    getPreviewQuote('office'),
  ])

  const previewContexts: Record<ImportSource, CardContext | null> = {
    usa: usaQuote ? previewContextOf(usaQuote) : null,
    china: chinaQuote ? previewContextOf(chinaQuote) : null,
    office: officeQuote ? previewContextOf(officeQuote) : null,
  }

  // Decisión 5, §7.b: sólo tiene sentido contar cuando hay una publicada —
  // sin ella no hay nada que "proteger" al publicar (origen recién creado).
  const EMPTY_USAGE: CardTemplateUsage = { total: 0, onPublished: 0 }
  const usageEntries = await Promise.all(
    (Object.keys(history) as ImportSource[]).map(async (source) => {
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
    ImportSource,
    CardTemplateUsage
  >

  return (
    <CardTemplatesAdmin
      history={history}
      previewContexts={previewContexts}
      usageBySource={usageBySource}
      variablesBySource={VARIABLES_BY_SOURCE}
      onSaveDraft={saveCardTemplateDraft}
      onPublish={publishCardTemplateDraft}
      onLoadIntoDraft={loadCardTemplateVersionIntoDraft}
      onDiscardDraft={discardCardTemplateDraft}
    />
  )
}
