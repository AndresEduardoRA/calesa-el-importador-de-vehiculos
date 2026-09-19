'use client'

import {
  addItemRowAfter,
  duplicateItemRow,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  moveItemRow,
  removeItemRow,
  updateItemRow,
} from '@/features/cotizaciones/lib/card-templates/groups'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import {
  labelOf,
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  CardContext,
  ItemRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import { Section } from './content-section'
import { HideRulesSection } from './hide-rules-section'
import { NodeActions } from './node-actions'

/** §4.c: cuándo se muestra, igual que una fila fija. Sin `edit`: sólo
 *  lectura, como antes. */
export function ItemRowInspector({
  definition,
  groupId,
  row,
  context,
  variables,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  groupId: string
  row: ItemRow
  context: CardContext
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const address: NodeAddress = { kind: 'item-row', groupId, rowId: row.id }
  const group = definition.groups.find((g) => g.id === groupId)
  const index = group?.rows.findIndex((r) => r.id === row.id) ?? -1

  return (
    <div className="space-y-3">
      <HideRulesSection
        rules={row.hideWhen}
        context={context}
        {...(edit ? { variables } : {})}
        {...(edit
          ? {
              onChange: (hideWhen: ItemRow['hideWhen']) =>
                edit((d) => updateItemRow(d, groupId, row.id, { hideWhen }), {
                  label: 'reglas de ocultar',
                }),
            }
          : {})}
      />
      <Section title="Celdas">
        <ul className="space-y-1">
          {Object.keys(row.cells).map((columnId) => {
            const cellAddress: NodeAddress = {
              kind: 'item-cell',
              groupId,
              rowId: row.id,
              columnId,
            }
            return (
              <li key={columnId}>
                <button
                  type="button"
                  onClick={() => onSelect(cellAddress)}
                  className="flex min-h-11 w-full items-center rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2) lg:min-h-0"
                >
                  {labelOf(definition, cellAddress)}
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      {edit && group && (
        <NodeActions
          actions={[
            {
              label: 'Subir',
              disabled: index <= 0,
              onClick: () =>
                edit((d) => moveItemRow(d, groupId, row.id, 'up'), {
                  label: `subir «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Bajar',
              disabled: index === -1 || index >= group.rows.length - 1,
              onClick: () =>
                edit((d) => moveItemRow(d, groupId, row.id, 'down'), {
                  label: `bajar «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Duplicar',
              onClick: () => {
                const id = uniqueSlug(
                  row.id,
                  new Set(group.rows.map((r) => r.id)),
                )
                edit((d) => duplicateItemRow(d, groupId, row.id), {
                  label: `duplicar «${labelOf(definition, address)}»`,
                  selection: { kind: 'item-row', groupId, rowId: id },
                })
              },
            },
            {
              label: 'Eliminar',
              danger: true,
              onClick: () =>
                edit((d) => removeItemRow(d, groupId, row.id), {
                  label: `eliminar «${labelOf(definition, address)}»`,
                  selection: parentAddress(address) ?? { kind: 'card' },
                }),
            },
            {
              label: '+ Fila debajo',
              onClick: () => {
                const id = uniqueSlug(
                  'fila',
                  new Set(group.rows.map((r) => r.id)),
                )
                edit((d) => addItemRowAfter(d, groupId, row.id, id), {
                  label: '+ fila',
                  selection: { kind: 'item-row', groupId, rowId: id },
                })
              },
            },
          ]}
        />
      )}
    </div>
  )
}
