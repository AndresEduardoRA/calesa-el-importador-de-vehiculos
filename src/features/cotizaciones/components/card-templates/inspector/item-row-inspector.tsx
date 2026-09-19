import {
  labelOf,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type {
  CardContext,
  ItemRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Section } from './content-section'
import { HideRulesSection } from './hide-rules-section'
import { NodeActions } from './node-actions'

/** §4.c: cuándo se muestra, igual que una fila fija. */
export function ItemRowInspector({
  definition,
  groupId,
  row,
  context,
  onSelect,
}: {
  definition: QuoteCardDefinition
  groupId: string
  row: ItemRow
  context: CardContext
  onSelect: (address: NodeAddress) => void
}) {
  return (
    <div className="space-y-3">
      <HideRulesSection rules={row.hideWhen} context={context} />
      <Section title="Celdas">
        <ul className="space-y-1">
          {Object.keys(row.cells).map((columnId) => {
            const address: NodeAddress = {
              kind: 'item-cell',
              groupId,
              rowId: row.id,
              columnId,
            }
            return (
              <li key={columnId}>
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
        actions={['Subir', 'Bajar', 'Duplicar', 'Eliminar', '+ Fila debajo']}
      />
    </div>
  )
}
