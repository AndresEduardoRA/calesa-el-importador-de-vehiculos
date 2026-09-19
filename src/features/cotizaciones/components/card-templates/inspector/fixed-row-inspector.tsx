import {
  labelOf,
  type FixedSection,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  CardContext,
  FixedRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Section } from './content-section'
import { HideRulesSection } from './hide-rules-section'
import { NodeActions } from './node-actions'

/** §4.c: cuándo se muestra + la lista de celdas de la fila. */
export function FixedRowInspector({
  definition,
  section,
  row,
  context,
  onSelect,
}: {
  definition: QuoteCardDefinition
  section: FixedSection
  row: FixedRow
  context: CardContext
  onSelect: (address: NodeAddress) => void
}) {
  return (
    <div className="space-y-3">
      <HideRulesSection rules={row.hideWhen} context={context} />
      <Section title="Celdas">
        <ul className="space-y-1">
          {row.cells.map((_, i) => {
            const address: NodeAddress = {
              kind: 'fixed-cell',
              section,
              rowId: row.id,
              index: i,
            }
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => onSelect(address)}
                  className="block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
                >
                  {labelOf(definition, address)}
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      <NodeActions
        actions={['Subir', 'Bajar', 'Duplicar', 'Eliminar', '+ Celda']}
      />
    </div>
  )
}
