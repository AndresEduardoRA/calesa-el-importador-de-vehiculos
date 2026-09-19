'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  addFixedRow,
  addTotalsAsideCell,
  defaultAsideCell,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import {
  labelOf,
  type FixedSection,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { Section } from './content-section'
import { NodeActions } from './node-actions'

function AddRowForm({
  onAdd,
  onDone,
}: {
  onAdd: (text: string) => void
  onDone: () => void
}) {
  const [text, setText] = useState('')
  function submit() {
    const trimmed = text.trim()
    if (!trimmed) {
      return
    }
    onAdd(trimmed)
    onDone()
  }
  return (
    <div className="flex items-center gap-2">
      <input
        className="input h-11 flex-1 lg:h-auto"
        autoFocus
        placeholder="Texto de la fila nueva"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button
        type="button"
        className="btn btn-secondary btn-sm h-11 lg:h-auto"
        onClick={submit}
        disabled={!text.trim()}
      >
        <Plus size={13} /> Agregar
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm h-11 lg:h-auto"
        onClick={onDone}
      >
        Cancelar
      </button>
    </div>
  )
}

/** §4.c: la lista de filas de un bloque fijo; en Totales, además sus celdas
 *  laterales. Sin `edit`: sólo lectura, como antes. */
export function SectionInspector({
  definition,
  section,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  section: FixedSection
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const [addingRow, setAddingRow] = useState(false)
  const rows =
    section === 'totals' ? definition.totals.rows : definition[section]

  return (
    <div className="space-y-3">
      <Section title="Filas">
        {rows.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">Sin filas.</p>
        ) : (
          <ul className="space-y-1">
            {rows.map((row) => {
              const address: NodeAddress = {
                kind: 'fixed-row',
                section,
                rowId: row.id,
              }
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(address)}
                    className="flex min-h-11 w-full items-center rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2) lg:min-h-0"
                  >
                    {labelOf(definition, address)}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {addingRow && edit && (
          <AddRowForm
            onDone={() => setAddingRow(false)}
            onAdd={(text) => {
              const id = uniqueSlug(text, new Set(rows.map((r) => r.id)))
              edit((d) => addFixedRow(d, section, { afterRowId: null, text }), {
                label: `+ fila «${text}»`,
                selection: { kind: 'fixed-row', section, rowId: id },
              })
            }}
          />
        )}
      </Section>

      {section === 'totals' && (
        <Section title="Celdas laterales">
          {definition.totals.aside.length === 0 ? (
            <p className="text-xs text-(--color-ink-soft)">Ninguna.</p>
          ) : (
            <ul className="space-y-1">
              {definition.totals.aside.map((_, i) => {
                const address: NodeAddress = { kind: 'totals-aside', index: i }
                return (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => onSelect(address)}
                      className="flex min-h-11 w-full items-center rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2) lg:min-h-0"
                    >
                      {labelOf(definition, address)}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      )}

      {edit && (
        <NodeActions
          actions={[
            { label: '+ Fila', onClick: () => setAddingRow(true) },
            ...(section === 'totals'
              ? [
                  {
                    label: '+ Celda lateral',
                    onClick: () => {
                      const index = definition.totals.aside.length
                      edit((d) => addTotalsAsideCell(d, defaultAsideCell(d)), {
                        label: '+ celda lateral de totales',
                        selection: { kind: 'totals-aside', index },
                      })
                    },
                  },
                ]
              : []),
          ]}
        />
      )}
    </div>
  )
}
