import { AlertTriangle } from 'lucide-react'
import { diffCardDefinition } from '@/features/cotizaciones/lib/card-templates/diff'

/**
 * Aviso "lo que ves acá no es lo que se está exportando ahora mismo", cuando
 * el borrador difiere de la publicada — espejo de `FormulaDraftNotice`, pero
 * con un conteo de diferencias en vez de la lista de params (acá lo que
 * importa es la tarjeta renderizada, no una tabla de números — §11).
 */
export function CardTemplateDraftNotice({
  draftDefinition,
  publishedDefinition,
  publishedVersion,
}: {
  draftDefinition: unknown
  publishedDefinition: unknown | null
  publishedVersion: number | null
}) {
  if (!publishedDefinition) {
    return null
  }
  const diff = diffCardDefinition(publishedDefinition, draftDefinition)
  if (diff.length === 0) {
    return null
  }
  return (
    <div
      className="flex items-start gap-2.5 rounded-lg border border-(--color-amber) px-3 py-2.5 text-sm"
      style={{
        background:
          'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
      }}
    >
      <AlertTriangle
        size={16}
        className="mt-0.5 shrink-0 text-(--viz-status-warn)"
      />
      <p className="font-medium text-(--viz-status-warn)">
        Lo que se está exportando hoy es la v{publishedVersion} publicada — este
        borrador difiere en {diff.length}{' '}
        {diff.length === 1 ? 'campo' : 'campos'}. Mirá la vista previa antes de
        publicar.
      </p>
    </div>
  )
}
