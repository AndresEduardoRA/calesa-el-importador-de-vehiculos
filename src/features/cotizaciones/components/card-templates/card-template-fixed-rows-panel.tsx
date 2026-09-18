'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import { CellEditor, HideRulesEditor } from './card-template-field-controls'
import type {
  Cell,
  FixedRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

/**
 * Editor genérico de una lista de `FixedRow` — lo usan la cabecera, el pie y
 * las filas de totales (§3.1: `header`/`footer`/`totals.rows` son las tres
 * el mismo tipo). Cada celda declara `span` por id de columna; nunca hay un
 * `colSpan` numérico a mano.
 */
export function FixedRowsPanel({
  title,
  description,
  definition,
  rows,
  variables,
  onChange,
  allowHideWhen = true,
}: {
  title: string
  description?: string
  definition: QuoteCardDefinition
  rows: FixedRow[]
  variables: Record<string, CardVariableMeta>
  onChange: (rows: FixedRow[]) => void
  allowHideWhen?: boolean
}) {
  const [newRowLabel, setNewRowLabel] = useState('')

  function updateRow(i: number, patch: Partial<FixedRow>) {
    const next = [...rows]
    next[i] = { ...next[i]!, ...patch }
    onChange(next)
  }

  function moveRow(i: number, dir: 'up' | 'down') {
    const j = dir === 'up' ? i - 1 : i + 1
    if (j < 0 || j >= rows.length) {
      return
    }
    const next = [...rows]
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    onChange(next)
  }

  function addRow() {
    const label = newRowLabel.trim()
    if (!label) {
      return
    }
    const id = uniqueSlug(label, new Set(rows.map((r) => r.id)))
    const defaultStyle = Object.keys(definition.styles)[0] ?? 'blank'
    const cell: Cell = {
      span: 'all',
      style: defaultStyle,
      content: { kind: 'text', text: label },
    }
    onChange([...rows, { id, cells: [cell] }])
    setNewRowLabel('')
  }

  function removeRow(i: number) {
    onChange(rows.filter((_, ri) => ri !== i))
  }

  function addCell(i: number) {
    const row = rows[i]!
    const defaultStyle = Object.keys(definition.styles)[0] ?? 'blank'
    const cell: Cell = {
      span: [definition.columns[0]!.id, definition.columns[0]!.id],
      style: defaultStyle,
      content: { kind: 'blank' },
    }
    updateRow(i, { cells: [...row.cells, cell] })
  }

  return (
    <Card className="space-y-3 p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {description && (
        <p className="text-xs text-(--color-ink-faint)">{description}</p>
      )}

      <div className="space-y-3">
        {rows.map((row, i) => (
          <div
            key={row.id}
            className="space-y-2 rounded-md border border-(--color-line) bg-(--color-surface-2) p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs text-(--color-ink-faint)">
                {row.id}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => moveRow(i, 'up')}
                  disabled={i === 0}
                >
                  <ChevronUp size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => moveRow(i, 'down')}
                  disabled={i === rows.length - 1}
                >
                  <ChevronDown size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                  onClick={() => removeRow(i)}
                >
                  <Trash2 size={13} /> Quitar fila
                </button>
              </div>
            </div>

            {allowHideWhen && (
              <HideRulesEditor
                rules={row.hideWhen ?? []}
                variables={variables}
                onChange={(hideWhen) => updateRow(i, { hideWhen })}
              />
            )}

            <div className="space-y-2">
              {row.cells.map((cell, ci) => (
                <CellEditor
                  key={ci}
                  cell={cell}
                  definition={definition}
                  variables={variables}
                  onChange={(next) => {
                    const cells = [...row.cells]
                    cells[ci] = next
                    updateRow(i, { cells })
                  }}
                  {...(row.cells.length > 1
                    ? {
                        onRemove: () =>
                          updateRow(i, {
                            cells: row.cells.filter((_, x) => x !== ci),
                          }),
                      }
                    : {})}
                />
              ))}
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => addCell(i)}
            >
              <Plus size={13} /> Agregar celda
            </button>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 border-t border-(--color-line) pt-3">
        <input
          className="input flex-1"
          placeholder="Texto de la fila nueva"
          value={newRowLabel}
          onChange={(e) => setNewRowLabel(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={addRow}
          disabled={!newRowLabel.trim()}
        >
          <Plus size={13} /> Agregar fila
        </button>
      </div>
    </Card>
  )
}
