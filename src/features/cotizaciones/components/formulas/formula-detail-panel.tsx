import { Card } from '@/components/ui/ui'
import { formulaSourcesWithKey } from '@/features/configuracion/lib/quote-formula'
import {
  findFormulaRow,
  type FormulaRow,
} from '@/features/configuracion/lib/quote-formula-rows'
import { IMPORT_SOURCE_LABEL } from '@/features/cotizaciones/constants'
import type { ImportSource } from '@/types/database'

/** «China y Compra directa USA» / «USA, China y Compra directa USA». */
function joinLabels(sources: readonly ImportSource[]): string {
  const labels = sources.map((s) => IMPORT_SOURCE_LABEL[s] ?? s)
  return labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} y ${labels.at(-1)}`
}

/**
 * Panel "De dónde sale": fórmula corta + descripción de la fila elegida,
 * "Depende de" (sus precedentes, resueltos a label) y el aviso de clave
 * compartida — mismo texto literal que ya tenía `formula-editor.tsx`, sólo
 * movido acá porque ese componente se borró.
 */
export function FormulaDetailPanel({
  source,
  row,
}: {
  source: ImportSource
  row: FormulaRow | undefined
}) {
  if (!row) {
    return null
  }

  const precedentLabels = row.precedents
    .map((id) => findFormulaRow(source, id)?.label)
    .filter((label): label is string => label != null)

  // Los OTROS orígenes cuya fórmula tiene una clave con el mismo nombre.
  const others =
    row.kind === 'param'
      ? formulaSourcesWithKey(row.settingKey).filter((s) => s !== source)
      : []
  const showShared = others.length > 0
  const otherLabel = joinLabels(others)

  return (
    <Card className="overflow-hidden p-0">
      <div className="bg-(--color-ink) px-3 py-1.5 text-[11px] font-bold tracking-wide text-white uppercase">
        De dónde sale
      </div>
      <div className="space-y-3 p-3.5">
        <div>
          <p className="text-sm font-semibold">{row.label}</p>
          <p className="mt-0.5 font-mono text-[11.5px] text-(--color-copper)">
            {row.formula}
          </p>
        </div>
        <p className="text-[12.5px] leading-relaxed text-(--color-ink-soft)">
          {row.description}
        </p>

        {precedentLabels.length > 0 && (
          <div>
            <p className="mb-1.5 text-[10.5px] font-semibold tracking-wide text-(--color-ink-faint) uppercase">
              Depende de
            </p>
            <div className="flex flex-wrap gap-1.5">
              {precedentLabels.map((label) => (
                <span
                  key={label}
                  className="rounded-[5px] border border-dashed border-(--color-amber) px-2 py-0.5 text-[11.5px] text-(--viz-status-warn)"
                  style={{
                    background:
                      'color-mix(in oklab, var(--viz-status-warn) 14%, var(--color-card-bg))',
                  }}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>
        )}

        {showShared && (
          <div
            className="flex gap-2 rounded-lg border border-(--color-amber)/35 px-2.5 py-2"
            style={{
              background:
                'color-mix(in oklab, var(--color-amber) 8%, var(--color-card-bg))',
            }}
          >
            <span className="text-[11.5px] leading-relaxed text-(--viz-status-warn)">
              También existe en {otherLabel}, con su propio valor — cambiarlo
              acá no lo mueve allá.
            </span>
          </div>
        )}

        {row.kind === 'param' && (
          <div className="border-t border-(--color-line) pt-2.5 font-mono text-[11px] text-(--color-ink-faint)">
            {row.settingKey}
          </div>
        )}
      </div>
    </Card>
  )
}
