import { requireRole } from '@/features/auth/lib/auth'
import { CardTemplateCanvasScreen } from '@/features/cotizaciones/components/card-templates/card-template-canvas-screen'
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
 * El lienzo de plantillas en solo lectura (docs/rediseno/
 * plantillas-tarjeta-plan.md, commit 5 de §14): una copia de la pantalla de
 * `/configuracion/cotizacion/plantillas`, en una ruta que NADIE enlaza
 * todavía (comprobado con `grep`, no de memoria). Sirve para construir la
 * selección y el inspector sin arriesgar la pantalla real, que sigue siendo
 * la única que edita.
 *
 * Vive en `(editor)` (pantalla completa, sin sidebar/topbar) porque es
 * donde va a terminar cuando el commit que retira los ocho paneles mueva
 * esta página a la URL de siempre — nunca van a convivir las dos en la
 * misma URL (§3.d del plan).
 */
export default async function CardTemplatesCanvasPage() {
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
    <CardTemplateCanvasScreen
      history={{ usa: usaHistory, china: chinaHistory, office: officeHistory }}
      previewContexts={previewContexts}
      variablesBySource={VARIABLES_BY_SOURCE}
    />
  )
}
