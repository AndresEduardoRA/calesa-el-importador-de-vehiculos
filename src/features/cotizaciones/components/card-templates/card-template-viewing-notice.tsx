import { AlertTriangle } from 'lucide-react'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import { STATUS_LABEL } from '@/features/cotizaciones/components/formulas/formula-history-status'
import type { CardTemplateVersionHistoryRow } from '@/features/cotizaciones/queries/card-template-version-history'

/**
 * Simétrico a `CardTemplateDraftNotice`, para cuando lo que se está mirando
 * NO es el borrador ni la publicada — una archivada (modo lectura del
 * historial). `STATUS_LABEL` se reusa tal cual del editor de fórmulas: son
 * los mismos tres estados (draft/published/archived), no hace falta un mapa
 * propio.
 */
export function CardTemplateViewingNotice({
  viewedRow,
  publishedRow,
}: {
  viewedRow: CardTemplateVersionHistoryRow
  publishedRow: CardTemplateVersionHistoryRow | null
}) {
  if (!publishedRow || viewedRow.id === publishedRow.id) {
    return null
  }
  const diff = diffCardDefinition(publishedRow.definition, viewedRow.definition)
  if (diff.length === 0) {
    return null
  }
  const viewedLabel =
    viewedRow.version != null
      ? `v${viewedRow.version}`
      : STATUS_LABEL[viewedRow.status]

  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-(--color-amber-ink)/40 bg-amber-50 px-3 py-2.5 text-sm dark:bg-amber-500/15">
      <AlertTriangle
        size={16}
        className="mt-0.5 shrink-0 text-(--color-amber-ink)"
      />
      <p className="font-medium text-(--color-amber-ink)">
        Estás viendo la {viewedLabel} ({STATUS_LABEL[viewedRow.status]}): las
        cotizaciones que se emitieron con ella siguen viendo este aspecto. Lo
        que se exporta hoy es la v{publishedRow.version} publicada, con{' '}
        {diff.length} {diff.length === 1 ? 'diferencia' : 'diferencias'}. Para
        cambiarla: «Cargar en el borrador» — se edita una copia y se publica de
        nuevo.
      </p>
    </div>
  )
}
