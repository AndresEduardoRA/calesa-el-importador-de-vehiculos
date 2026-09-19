'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
  addGroupAsideCell,
  addGroupWithLabel,
  addItemRowAfter,
  defaultAsideCell,
  duplicateGroup,
} from '@/features/cotizaciones/lib/card-templates/edit-ops'
import {
  moveGroup,
  removeGroup,
} from '@/features/cotizaciones/lib/card-templates/groups'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import { SWATCH_FALLBACK_HEX } from '@/features/cotizaciones/lib/card-templates/palette-defaults'
import {
  labelOf,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type {
  Group,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { Section } from './content-section'
import { NodeActions } from './node-actions'

function Swatch({ hex }: { hex: string }) {
  return (
    <span
      className="inline-block size-3.5 rounded-sm border border-(--color-line) align-text-bottom"
      style={{ background: hex }}
    />
  )
}

/** §4.c: banda, celdas laterales (cambio y plazo) y filas del grupo. Sin
 *  `edit`: sólo lectura, como antes. */
export function GroupInspector({
  definition,
  group,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  group: Group
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const [addingRow, setAddingRow] = useState(false)
  const [newRowLabel, setNewRowLabel] = useState('')
  const address: NodeAddress = { kind: 'group', groupId: group.id }
  const index = definition.groups.findIndex((g) => g.id === group.id)

  function submitRow() {
    const trimmed = newRowLabel.trim()
    if (!trimmed || !edit) {
      return
    }
    const id = uniqueSlug(trimmed, new Set(group.rows.map((r) => r.id)))
    edit((d) => addItemRowAfter(d, group.id, null, id), {
      label: `+ fila «${trimmed}»`,
      selection: { kind: 'item-row', groupId: group.id, rowId: id },
    })
    setNewRowLabel('')
    setAddingRow(false)
  }

  return (
    <div className="space-y-3">
      <Section title="Banda">
        {edit ? (
          <select
            className="select"
            value={group.band ?? ''}
            onChange={(e) => {
              const bandToken = e.target.value
              edit(
                (d) => ({
                  ...d,
                  groups: d.groups.map((g) => {
                    if (g.id !== group.id) {
                      return g
                    }
                    if (!bandToken) {
                      const { band: _band, ...rest } = g
                      return rest
                    }
                    return { ...g, band: bandToken }
                  }),
                }),
                { label: 'banda del grupo' },
              )
            }}
          >
            <option value="">sin banda</option>
            {Object.keys(definition.palette).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : group.band ? (
          <div className="flex items-center gap-1.5 text-xs">
            <Swatch
              hex={definition.palette[group.band] ?? SWATCH_FALLBACK_HEX}
            />
            <span className="font-mono">{group.band}</span>
          </div>
        ) : (
          <p className="text-xs text-(--color-ink-soft)">Sin banda.</p>
        )}
      </Section>

      <Section title="Cambio y plazo">
        {group.aside.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">
            Ninguna celda lateral.
          </p>
        ) : (
          <ul className="space-y-1">
            {group.aside.map((_, i) => {
              const asideAddress: NodeAddress = {
                kind: 'group-aside',
                groupId: group.id,
                index: i,
              }
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => onSelect(asideAddress)}
                    className="block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
                  >
                    {labelOf(definition, asideAddress)}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {edit && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const idx = group.aside.length
              edit((d) => addGroupAsideCell(d, group.id, defaultAsideCell(d)), {
                label: '+ celda de cambio/plazo',
                selection: {
                  kind: 'group-aside',
                  groupId: group.id,
                  index: idx,
                },
              })
            }}
          >
            <Plus size={13} /> Agregar celda
          </button>
        )}
      </Section>

      <Section title="Filas">
        {group.rows.length === 0 ? (
          <p className="text-xs text-(--color-ink-soft)">
            Sin filas: no se dibuja.
          </p>
        ) : (
          <ul className="space-y-1">
            {group.rows.map((row) => {
              const rowAddress: NodeAddress = {
                kind: 'item-row',
                groupId: group.id,
                rowId: row.id,
              }
              return (
                <li key={row.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(rowAddress)}
                    className="block w-full rounded px-1.5 py-1 text-left text-xs hover:bg-(--color-surface-2)"
                  >
                    {labelOf(definition, rowAddress)}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {edit &&
          (addingRow ? (
            <div className="flex items-center gap-2">
              <input
                className="input flex-1"
                autoFocus
                placeholder="Nombre de la fila nueva"
                value={newRowLabel}
                onChange={(e) => setNewRowLabel(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={submitRow}
                disabled={!newRowLabel.trim()}
              >
                <Plus size={13} /> Agregar
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setAddingRow(false)}
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setAddingRow(true)}
            >
              <Plus size={13} /> Agregar fila
            </button>
          ))}
      </Section>

      {edit && (
        <NodeActions
          actions={[
            {
              label: 'Subir',
              disabled: index <= 0,
              onClick: () =>
                edit((d) => moveGroup(d, group.id, 'up'), {
                  label: `subir «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Bajar',
              disabled: index === -1 || index >= definition.groups.length - 1,
              onClick: () =>
                edit((d) => moveGroup(d, group.id, 'down'), {
                  label: `bajar «${labelOf(definition, address)}»`,
                }),
            },
            {
              label: 'Duplicar',
              onClick: () => {
                const id = uniqueSlug(
                  group.id,
                  new Set(definition.groups.map((g) => g.id)),
                )
                edit((d) => duplicateGroup(d, group.id), {
                  label: `duplicar «${labelOf(definition, address)}»`,
                  selection: { kind: 'group', groupId: id },
                })
              },
            },
            {
              label: 'Eliminar',
              danger: true,
              onClick: () =>
                edit((d) => removeGroup(d, group.id), {
                  label: `eliminar «${labelOf(definition, address)}»`,
                  selection: { kind: 'card' },
                }),
            },
            {
              label: '+ Grupo debajo',
              onClick: () => {
                const label = `Grupo ${definition.groups.length + 1}`
                const id = uniqueSlug(
                  label,
                  new Set(definition.groups.map((g) => g.id)),
                )
                edit((d) => addGroupWithLabel(d, label, group.id), {
                  label: '+ grupo',
                  selection: { kind: 'group', groupId: id },
                })
              },
            },
          ]}
        />
      )}
    </div>
  )
}
