'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  MIN_COLUMN_WIDTH,
  addColumnWithLabel,
  removeColumnFromDefinition,
  resizeColumn,
  updateColumnLabel,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import { slugify } from '@/features/cotizaciones/lib/card-templates/ids'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Row, Section } from './content-section'
import { NodeActions } from './node-actions'

const WIDTH_STEP = 1

function AddColumnForm({
  definition,
  afterColumnId,
  widthSourceColumnId,
  onDone,
  edit,
}: {
  definition: QuoteCardDefinition
  afterColumnId: string | null
  widthSourceColumnId: string
  onDone: () => void
  edit: EditCardDefinition
}) {
  const [label, setLabel] = useState('')
  const [width, setWidth] = useState(80)
  const source = definition.columns.find((c) => c.id === widthSourceColumnId)
  const wouldBeInvalid = !source || source.width - width <= 0

  function add() {
    const trimmed = label.trim()
    if (!trimmed || wouldBeInvalid) {
      return
    }
    edit(
      (d) =>
        addColumnWithLabel(d, trimmed, {
          afterColumnId,
          widthSourceColumnId,
          width,
        }),
      {
        label: `+ columna «${trimmed}»`,
        selection: { kind: 'column', columnId: slugify(trimmed) },
      },
    )
    onDone()
  }

  return (
    <div className="space-y-1.5 rounded-md border border-(--color-line) p-2.5">
      <input
        className="input h-11 w-full lg:h-auto"
        autoFocus
        placeholder="Etiqueta (ej: Garantía)"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="number"
          className="input h-11 w-20 lg:h-auto"
          min={1}
          value={width}
          onChange={(e) => setWidth(Number(e.target.value))}
        />
        <span className="text-xs text-(--color-ink-faint)">
          px, restado de «{source?.label ?? widthSourceColumnId}»
        </span>
      </div>
      {wouldBeInvalid && source && (
        <p className="text-xs text-(--color-rust-ink)">
          «{source.label}» sólo tiene {source.width}px.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="btn btn-ghost btn-sm h-11 lg:h-auto"
          onClick={onDone}
        >
          Cancelar
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm h-11 lg:h-auto"
          onClick={add}
          disabled={!label.trim() || wouldBeInvalid}
        >
          <Plus size={13} /> Agregar
        </button>
      </div>
    </div>
  )
}

/** §4.c: etiqueta, ancho (con −/+ que compensa la vecina) y las acciones de
 *  agregar/quitar. Sin `edit` (viendo una versión que no es el borrador,
 *  §10 caso 6): sólo lectura, como antes. */
export function ColumnInspector({
  definition,
  column,
  edit,
}: {
  definition: QuoteCardDefinition
  column: QuoteCardColumn
  edit?: EditCardDefinition
}) {
  const [adding, setAdding] = useState<'left' | 'right' | null>(null)
  const [removeAbsorbId, setRemoveAbsorbId] = useState('')

  if (!edit) {
    return (
      <div className="space-y-3">
        <Section title="Columna">
          <Row label="Id" value={column.id} mono />
          <Row label="Etiqueta" value={column.label || '(sin etiqueta)'} />
          <Row label="Ancho" value={`${column.width}px`} mono />
        </Section>
      </div>
    )
  }

  const index = definition.columns.findIndex((c) => c.id === column.id)
  const isLast = index === definition.columns.length - 1
  const neighborId = isLast
    ? definition.columns[index - 1]?.id
    : definition.columns[index + 1]?.id
  const neighbor = definition.columns.find((c) => c.id === neighborId)
  const otherColumns = definition.columns.filter((c) => c.id !== column.id)
  const absorbInto = removeAbsorbId || (otherColumns[0]?.id ?? '')

  function resize(delta: number) {
    edit!((d) => resizeColumn(d, column.id, delta), {
      label: `ancho de «${column.label}»`,
      coalesceKey: `resize-column:${column.id}`,
    })
  }

  return (
    <div className="space-y-3">
      <Section title="Columna">
        <Row label="Id" value={column.id} mono />
        <label className="flex items-center justify-between gap-3 text-xs">
          <span className="shrink-0 text-(--color-ink-faint)">Etiqueta</span>
          <input
            className="input h-11 w-40 lg:h-auto"
            value={column.label}
            onChange={(e) =>
              edit((d) => updateColumnLabel(d, column.id, e.target.value), {
                label: 'etiqueta de columna',
                coalesceKey: `label:${column.id}`,
              })
            }
          />
        </label>
        <div className="flex items-center justify-between gap-3 text-xs">
          <span className="text-(--color-ink-faint)">Ancho</span>
          <span className="flex items-center gap-1.5">
            <button
              type="button"
              className="btn btn-ghost btn-sm h-11 lg:h-auto"
              onClick={() => resize(-WIDTH_STEP)}
              disabled={column.width <= MIN_COLUMN_WIDTH}
            >
              −
            </button>
            <span className="w-14 text-center font-mono">{column.width}px</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm h-11 lg:h-auto"
              onClick={() => resize(WIDTH_STEP)}
              disabled={!neighbor || neighbor.width <= MIN_COLUMN_WIDTH}
            >
              +
            </button>
          </span>
        </div>
      </Section>

      {adding && (
        <AddColumnForm
          definition={definition}
          afterColumnId={
            adding === 'left'
              ? index > 0
                ? definition.columns[index - 1]!.id
                : null
              : column.id
          }
          widthSourceColumnId={column.id}
          onDone={() => setAdding(null)}
          edit={edit}
        />
      )}

      {definition.columns.length > 1 && (
        <Section title="Quitar columna">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-(--color-ink-faint)">ancho va a</span>
            <select
              className="select h-11 lg:h-auto"
              value={absorbInto}
              onChange={(e) => setRemoveAbsorbId(e.target.value)}
            >
              {otherColumns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </Section>
      )}

      <NodeActions
        actions={[
          { label: '+ a la izquierda', onClick: () => setAdding('left') },
          { label: '+ a la derecha', onClick: () => setAdding('right') },
          ...(definition.columns.length > 1 && absorbInto
            ? [
                {
                  label: 'Quitar columna',
                  danger: true,
                  onClick: () =>
                    edit(
                      (d) =>
                        removeColumnFromDefinition(d, column.id, absorbInto),
                      {
                        label: `quitar columna «${column.label}»`,
                        selection: { kind: 'card' },
                      },
                    ),
                },
              ]
            : []),
        ]}
      />
    </div>
  )
}
