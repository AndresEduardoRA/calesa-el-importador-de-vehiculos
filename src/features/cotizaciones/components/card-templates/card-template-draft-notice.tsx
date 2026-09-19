import { AlertTriangle } from 'lucide-react'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'
import type { CardTemplateUsage } from '@/features/cotizaciones/queries/card-template-usage'

/**
 * Aviso "lo que ves acá no es lo que se está exportando ahora mismo", cuando
 * el borrador difiere de la publicada — espejo de `FormulaDraftNotice`, pero
 * con un conteo de diferencias en vez de la lista de params (acá lo que
 * importa es la tarjeta renderizada, no una tabla de números — §11). Desde
 * la decisión 5 (§7.b) deja de ser sólo ese conteo: dice también qué protege
 * publicar — cuántas cotizaciones se emitieron con la vigente.
 */
export function CardTemplateDraftNotice({
  draftDefinition,
  publishedDefinition,
  publishedVersion,
  usage,
}: {
  draftDefinition: unknown
  publishedDefinition: unknown | null
  publishedVersion: number | null
  usage: CardTemplateUsage
}) {
  if (!publishedDefinition) {
    return null
  }
  const diff = diffCardDefinition(publishedDefinition, draftDefinition)
  if (diff.length === 0) {
    return null
  }
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-(--color-amber-ink)/40 bg-amber-50 px-3 py-2.5 text-sm dark:bg-amber-500/15">
      <AlertTriangle
        size={16}
        className="mt-0.5 shrink-0 text-(--color-amber-ink)"
      />
      <p className="font-medium text-(--color-amber-ink)">
        Lo que se exporta hoy es la v{publishedVersion} publicada
        {usage.total > 0
          ? ` (${usage.onPublished} de ${usage.total} cotizaciones)`
          : ''}
        . Este borrador no cambia ninguna cotización mientras no lo publiques —
        difiere en {diff.length} {diff.length === 1 ? 'campo' : 'campos'}. Mirá
        la vista previa antes de publicar.
      </p>
    </div>
  )
}
