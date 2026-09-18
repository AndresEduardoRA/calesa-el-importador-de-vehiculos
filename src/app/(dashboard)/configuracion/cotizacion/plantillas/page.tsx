import { requireRole } from '@/features/auth/lib/auth'
import { BackLink } from '@/components/ui/back-link'
import { PageHeader } from '@/components/ui/ui'
import { CardTemplatesAdmin } from '@/features/cotizaciones/components/card-templates'
import {
  saveCardTemplateDraft,
  publishCardTemplateDraft,
  loadCardTemplateVersionIntoDraft,
  discardCardTemplateDraft,
} from '@/features/configuracion/actions/card-template-actions'
import { getCardTemplateVersionHistory } from '@/features/cotizaciones/queries/card-template-version-history'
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
 * Editor visual de plantillas de tarjeta (docs/plantillas-cotizacion.md §10,
 * etapa 6, primera mitad). Sub-ruta propia: la página de
 * `/configuracion/cotizacion` ya está ocupada por el editor de fórmulas —
 * meter la plantilla ahí la volvería ilegible.
 */
export default async function CardTemplatesPage() {
  await requireRole('admin', 'owner')

  const [usaHistory, chinaHistory, officeHistory] = await Promise.all([
    getCardTemplateVersionHistory('usa'),
    getCardTemplateVersionHistory('china'),
    getCardTemplateVersionHistory('office'),
  ])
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

  return (
    <div className="section space-y-8">
      <BackLink href="/configuracion/cotizacion" label="Cotización" />

      <PageHeader
        title="Plantillas de la tarjeta de cotización"
        subtitle="Filas, columnas, textos y colores de la tarjeta que se comparte al cliente — un borrador por origen, publicar congela la versión para las cotizaciones ya emitidas."
      />

      <CardTemplatesAdmin
        history={{
          usa: usaHistory,
          china: chinaHistory,
          office: officeHistory,
        }}
        previewContexts={previewContexts}
        variablesBySource={VARIABLES_BY_SOURCE}
        onSaveDraft={saveCardTemplateDraft}
        onPublish={publishCardTemplateDraft}
        onLoadIntoDraft={loadCardTemplateVersionIntoDraft}
        onDiscardDraft={discardCardTemplateDraft}
      />
    </div>
  )
}
