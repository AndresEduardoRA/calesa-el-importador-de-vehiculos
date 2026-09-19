'use client'

import {
  addFixedCell,
  duplicateFixedRow,
  moveFixedRow,
  removeFixedRow,
  updateFixedRowHideWhen,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  labelOf,
  parentAddress,
  type FixedSection,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  CardContext,
  FixedRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'
import { Section } from './content-section'
import { HideRulesSection } from './hide-rules-section'
import { NodeActions } from './node-actions'

/** §4.c: cuándo se muestra + la lista de celdas de la fila. Sin `edit`
 *  (viendo una versión que no es el borrador): sólo lectura, como antes. */
export function FixedRowInspector({
  definition,
  section,
  row,
  context,
  variables,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  section: FixedSection
  row: FixedRow
  context: CardContext
  variables: Record<string, CardVariableMeta>
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const address: NodeAddress = { kind: 'fixed-row', section, rowId: row.id }
  const rows =
    section === 'totals' ? definition.totals.rows : definition[section]
  const index = rows.findIndex((r) => r.id === row.id)

  return (
    <div className="space-y-3">
      <HideRulesSection
        rules={row.hideWhen}
        context={context}
        {...(edit ? { variables } : {})}
        {...(edit
          ? {
              onChange: (hideWhen: FixedRow['hideWhen']) =>
                edit(
                  (d) => updateFixedRowHideWhen(d, section, row.id, hideWhen),
                  {
                    label: 'reglas de ocultar',
                  },
                ),
            }
          : {})}
      />
      <Section title="Celdas">
        <ul className="space-y-1">
          {row.cells.map((_, i) => {
            const cellAddress: NodeAddress = {
              kind: 'fixed-cell',
              section,
              rowId: row.id,
              index: i,
            }
            return (
              <li key={i}>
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
      {edit && (
        <NodeActions
          actions={[
            {
              label: 'Subir',
              disabled: index <= 0,
              onClick: () =>
                edit((d) => moveFixedRow(d, section, row.id, 'up'), {
                  label: `subir «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Bajar',
              disabled: index === -1 || index >= rows.length - 1,
              onClick: () =>
                edit((d) => moveFixedRow(d, section, row.id, 'down'), {
                  label: `bajar «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Duplicar',
              onClick: () =>
                edit((d) => duplicateFixedRow(d, section, row.id), {
                  label: `duplicar «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Eliminar',
              danger: true,
              onClick: () =>
                edit((d) => removeFixedRow(d, section, row.id), {
                  label: `eliminar «${labelOf(definition, address)}»`,
                  selection: parentAddress(address) ?? { kind: 'card' },
                }),
            },
            {
              label: '+ Celda',
              onClick: () =>
                edit(
                  (d) =>
                    addFixedCell(d, section, row.id, {
                      span: [d.columns[0]!.id, d.columns[0]!.id],
                      style: Object.keys(d.styles)[0] ?? 'blank',
                      content: { kind: 'blank' },
                    }),
                  {
                    label: '+ celda',
                    selection: {
                      kind: 'fixed-cell',
                      section,
                      rowId: row.id,
                      index: row.cells.length,
                    },
                  },
                ),
            },
          ]}
        />
      )}
    </div>
  )
}
