'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react'
import { Card } from '@/components/ui/ui'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import { setOptional } from '@/features/cotizaciones/lib/card-templates/set-optional'
import {
  addGroup,
  addItemRow,
  itemColumnsOfGroup,
  moveGroup,
  moveItemRow,
  removeGroup,
  removeItemRow,
  updateGroup,
  updateItemRow,
} from '@/features/cotizaciones/lib/card-templates/groups'
import {
  CellEditor,
  ContentEditor,
  HideRulesEditor,
  OverrideEditor,
} from './card-template-field-controls'
import type {
  Cell,
  Group,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { CardVariableMeta } from '@/features/cotizaciones/lib/card-variables/types'

/**
 * Los grupos de pago — la parte más grande del editor. Cada grupo es una
 * banda (1er pago, 2do pago, póliza…) con sus filas de ítem y, opcionalmente,
 * un `aside` (tipo de cambio, TC numérico, plazo) que se emite una sola vez
 * por grupo con `rowSpan: 'block'`.
 */
export function CardTemplateGroupsPanel({
  definition,
  variables,
  onChange,
}: {
  definition: QuoteCardDefinition
  variables: Record<string, CardVariableMeta>
  onChange: (next: QuoteCardDefinition) => void
}) {
  const [newGroupLabel, setNewGroupLabel] = useState('')

  function addNewGroup() {
    const label = newGroupLabel.trim()
    if (!label) {
      return
    }
    const id = uniqueSlug(label, new Set(definition.groups.map((g) => g.id)))
    onChange(addGroup(definition, { id, hideWhenEmpty: true }))
    setNewGroupLabel('')
  }

  return (
    <div className="space-y-4">
      {definition.groups.map((group, i) => (
        <GroupEditor
          key={group.id}
          definition={definition}
          group={group}
          index={i}
          isFirst={i === 0}
          isLast={i === definition.groups.length - 1}
          variables={variables}
          onChange={onChange}
        />
      ))}

      <Card className="flex items-center gap-2 p-4">
        <input
          className="input flex-1"
          placeholder="Nombre del grupo nuevo (ej: Tercer pago)"
          value={newGroupLabel}
          onChange={(e) => setNewGroupLabel(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={addNewGroup}
          disabled={!newGroupLabel.trim()}
        >
          <Plus size={13} /> Agregar grupo
        </button>
      </Card>
    </div>
  )
}

function GroupEditor({
  definition,
  group,
  index,
  isFirst,
  isLast,
  variables,
  onChange,
}: {
  definition: QuoteCardDefinition
  group: Group
  index: number
  isFirst: boolean
  isLast: boolean
  variables: Record<string, CardVariableMeta>
  onChange: (next: QuoteCardDefinition) => void
}) {
  const [newRowLabel, setNewRowLabel] = useState('')
  const itemColumns = itemColumnsOfGroup(definition, group)

  function addAsideCell() {
    const defaultStyle = Object.keys(definition.styles)[0] ?? 'blank'
    const cell: Cell = {
      span: [definition.columns[0]!.id, definition.columns[0]!.id],
      rowSpan: 'block',
      style: defaultStyle,
      content: { kind: 'text', text: '' },
    }
    onChange(
      updateGroup(definition, group.id, { aside: [...group.aside, cell] }),
    )
  }

  function updateAsideCell(i: number, next: Cell) {
    const aside = [...group.aside]
    aside[i] = next
    onChange(updateGroup(definition, group.id, { aside }))
  }

  function removeAsideCell(i: number) {
    onChange(
      updateGroup(definition, group.id, {
        aside: group.aside.filter((_, x) => x !== i),
      }),
    )
  }

  function setBand(bandToken: string) {
    const groups = definition.groups.map((g) => {
      if (g.id !== group.id) {
        return g
      }
      if (!bandToken) {
        const { band: _band, ...rest } = g
        return rest
      }
      return { ...g, band: bandToken }
    })
    onChange({ ...definition, groups })
  }

  function addRow() {
    const label = newRowLabel.trim()
    if (!label) {
      return
    }
    const id = uniqueSlug(label, new Set(group.rows.map((r) => r.id)))
    onChange(addItemRow(definition, group.id, id))
    setNewRowLabel('')
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-(--color-ink-faint)">
            {group.id}
          </span>
          <label className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
            <input
              type="checkbox"
              checked={group.hideWhenEmpty}
              onChange={(e) =>
                onChange(
                  updateGroup(definition, group.id, {
                    hideWhenEmpty: e.target.checked,
                  }),
                )
              }
            />
            Ocultar el grupo si queda sin filas visibles
          </label>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-xs text-(--color-ink-faint)">Banda</span>
          <select
            className="select"
            value={group.band ?? ''}
            onChange={(e) => setBand(e.target.value)}
          >
            <option value="">sin banda</option>
            {Object.keys(definition.palette).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onChange(moveGroup(definition, group.id, 'up'))}
            disabled={isFirst}
          >
            <ChevronUp size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onChange(moveGroup(definition, group.id, 'down'))}
            disabled={isLast}
          >
            <ChevronDown size={13} />
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm text-(--color-rust)"
            onClick={() => onChange(removeGroup(definition, group.id))}
          >
            <Trash2 size={13} /> Quitar grupo
          </button>
        </div>
      </div>

      {group.aside.length > 0 && (
        <div className="space-y-2 rounded-md bg-(--color-surface-2) p-2.5">
          <p className="text-xs font-medium text-(--color-ink-soft)">
            Tipo de cambio / plazo (se repite en cada fila visible)
          </p>
          {group.aside.map((cell, i) => (
            <CellEditor
              key={i}
              cell={cell}
              definition={definition}
              variables={variables}
              onChange={(next) => updateAsideCell(i, next)}
              onRemove={() => removeAsideCell(i)}
            />
          ))}
        </div>
      )}
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={addAsideCell}
      >
        <Plus size={13} /> Agregar celda de tipo de cambio/plazo
      </button>

      <div className="space-y-2 border-t border-(--color-line) pt-3">
        <p className="text-xs font-medium text-(--color-ink-soft)">
          {`Filas (${index + 1}${index === 0 ? 'er' : index === 1 ? 'do' : 'er'} grupo)`}
        </p>
        {group.rows.map((row, ri) => (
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
                  onClick={() =>
                    onChange(moveItemRow(definition, group.id, row.id, 'up'))
                  }
                  disabled={ri === 0}
                >
                  <ChevronUp size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    onChange(moveItemRow(definition, group.id, row.id, 'down'))
                  }
                  disabled={ri === group.rows.length - 1}
                >
                  <ChevronDown size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                  onClick={() =>
                    onChange(removeItemRow(definition, group.id, row.id))
                  }
                >
                  <Trash2 size={13} /> Quitar fila
                </button>
              </div>
            </div>

            <HideRulesEditor
              rules={row.hideWhen}
              variables={variables}
              onChange={(hideWhen) =>
                onChange(
                  updateItemRow(definition, group.id, row.id, { hideWhen }),
                )
              }
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {itemColumns.map((col) => {
                const itemCell = row.cells[col.id]
                if (!itemCell) {
                  return null
                }
                return (
                  <div
                    key={col.id}
                    className="space-y-1.5 rounded-md border border-(--color-line) bg-(--color-card-bg) p-2"
                  >
                    <p className="text-[11px] font-medium text-(--color-ink-faint)">
                      {col.label}
                    </p>
                    <ContentEditor
                      content={itemCell.content}
                      variables={variables}
                      onChange={(content) =>
                        onChange(
                          updateItemRow(definition, group.id, row.id, {
                            cells: {
                              ...row.cells,
                              [col.id]: { ...itemCell, content },
                            },
                          }),
                        )
                      }
                    />
                    <OverrideEditor
                      palette={definition.palette}
                      value={itemCell.override}
                      onChange={(override) =>
                        onChange(
                          updateItemRow(definition, group.id, row.id, {
                            cells: {
                              ...row.cells,
                              [col.id]: setOptional(
                                itemCell,
                                'override',
                                override,
                              ),
                            },
                          }),
                        )
                      }
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ))}

        <div className="flex items-center gap-2">
          <input
            className="input flex-1"
            placeholder="Nombre de la fila nueva (ej: DESCONSOLIDACION)"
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
      </div>
    </Card>
  )
}
