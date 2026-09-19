'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, Plus } from 'lucide-react'
import { addGroupWithLabel } from '@/features/cotizaciones/lib/card-templates/edit-ops'
import { uniqueSlug } from '@/features/cotizaciones/lib/card-templates/ids'
import {
  addressesEqual,
  addressKey,
  labelOf,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import {
  blockOutline,
  rowsOfBlock,
} from '@/features/cotizaciones/lib/card-templates/navigation'
import type { EditCardDefinition } from '@/features/cotizaciones/hooks/use-card-template-editor'
import type { CardLayout } from '@/features/cotizaciones/lib/card-templates/layout'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'
import { describeRule, rowHideWhen } from './canvas/hidden-rows-strip'

const CARD: NodeAddress = { kind: 'card' }

/**
 * Estructura (docs/rediseno/plantillas-tarjeta-plan.md §8, commit 12 de
 * §14): por debajo de `lg` la tarjeta escala a ~37% y cada fila mide unos
 * 13 px — nada tocable ahí. Esta lista recorre las MISMAS direcciones que
 * la regla y el gutter de escritorio (§4.b, `blockOutline`/`rowsOfBlock`,
 * los mismos que usa la navegación por teclado), a 44 px por fila, y es la
 * única forma de llegar a cada nodo con el pulgar: reemplaza tanto la
 * regla (columnas van por Resumen) como el gutter (arrastre va por
 * Subir/Bajar en la hoja del inspector).
 *
 * Incluye las filas ocultas y los grupos sin filas — igual que
 * `HiddenRowsStrip`, cuyo `describeRule`/`rowHideWhen` reusa: es la misma
 * información, sólo que acá vive en el único lugar donde el teléfono
 * navega, no en una franja aparte.
 */
export function StructureOutline({
  definition,
  layout,
  selection,
  onSelect,
  edit,
}: {
  definition: QuoteCardDefinition
  layout: CardLayout | null
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
  edit?: EditCardDefinition
}) {
  const [manual, setManual] = useState<Map<string, boolean>>(new Map())
  const blocks = blockOutline(definition)
  const visible = new Set(
    (layout?.rows ?? []).map((r) => addressKey(r.address)),
  )

  function blockKeyOfSelection(): string | null {
    for (const block of blocks) {
      if (addressesEqual(block, selection)) {
        return addressKey(block)
      }
      if (
        block.kind === 'group' &&
        selection.kind === 'group-aside' &&
        selection.groupId === block.groupId
      ) {
        return addressKey(block)
      }
      if (
        block.kind === 'section' &&
        block.section === 'totals' &&
        selection.kind === 'totals-aside'
      ) {
        return addressKey(block)
      }
      for (const row of rowsOfBlock(definition, block)) {
        if (addressesEqual(row, selection)) {
          return addressKey(block)
        }
        if (
          row.kind === 'fixed-row' &&
          selection.kind === 'fixed-cell' &&
          selection.section === row.section &&
          selection.rowId === row.rowId
        ) {
          return addressKey(block)
        }
        if (
          row.kind === 'item-row' &&
          selection.kind === 'item-cell' &&
          selection.groupId === row.groupId &&
          selection.rowId === row.rowId
        ) {
          return addressKey(block)
        }
      }
    }
    return null
  }

  const activeBlockKey = blockKeyOfSelection()

  function isExpanded(key: string): boolean {
    const forced = manual.get(key)
    return forced ?? key === activeBlockKey
  }

  function toggle(key: string) {
    setManual((prev) => new Map(prev).set(key, !isExpanded(key)))
  }

  function selectBlock(block: NodeAddress) {
    onSelect(block)
    const key = addressKey(block)
    if (!isExpanded(key)) {
      toggle(key)
    }
  }

  return (
    <div className="space-y-1">
      <p className="kicker px-1 text-(--color-copper-ink)">Estructura</p>
      <ul className="space-y-0.5">
        <li>
          <button
            type="button"
            onClick={() => onSelect(CARD)}
            className={cn(
              'flex min-h-11 w-full items-center rounded-md px-2 text-left text-sm font-medium',
              addressesEqual(selection, CARD)
                ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                : 'hover:bg-(--color-surface-2)',
            )}
          >
            Resumen
            <span className="ml-auto shrink-0 text-xs font-normal text-(--color-ink-faint)">
              columnas · paleta · roles · validación · versiones
            </span>
          </button>
        </li>
        {blocks.map((block) => {
          const key = addressKey(block)
          const expanded = isExpanded(key)
          const rows = rowsOfBlock(definition, block)
          const groupEmpty = block.kind === 'group' && rows.length === 0
          const isBlockSelected = addressesEqual(block, selection)
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() => selectBlock(block)}
                className={cn(
                  'flex min-h-11 w-full items-center gap-2 rounded-md px-2 text-left text-sm',
                  isBlockSelected
                    ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                    : 'hover:bg-(--color-surface-2)',
                )}
              >
                {expanded ? (
                  <ChevronDown size={14} className="shrink-0" aria-hidden />
                ) : (
                  <ChevronRight size={14} className="shrink-0" aria-hidden />
                )}
                <span className="flex-1 truncate font-medium">
                  {labelOf(definition, block)}
                </span>
                <span className="shrink-0 text-xs text-(--color-ink-faint)">
                  {groupEmpty
                    ? 'sin filas: no se dibuja'
                    : `${rows.length} fila${rows.length === 1 ? '' : 's'}`}
                </span>
              </button>
              {expanded && rows.length > 0 && (
                <ul className="ml-5 space-y-0.5 border-l border-(--color-line) pl-2">
                  {rows.map((row) => {
                    const rowKey = addressKey(row)
                    const isSelected = addressesEqual(row, selection)
                    const isHidden = !visible.has(rowKey)
                    const rules = isHidden
                      ? (rowHideWhen(definition, row) ?? [])
                      : []
                    const reason = !isHidden
                      ? null
                      : rules.length > 0
                        ? rules.map(describeRule).join(' o ')
                        : 'oculta con esta referencia'
                    return (
                      <li key={rowKey}>
                        <button
                          type="button"
                          onClick={() => onSelect(row)}
                          className={cn(
                            'flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm',
                            isSelected
                              ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                              : 'hover:bg-(--color-surface-2)',
                          )}
                        >
                          <span className="truncate">
                            {labelOf(definition, row)}
                          </span>
                          {reason && (
                            <span className="shrink-0 text-xs text-(--color-ink-faint)">
                              {reason}
                            </span>
                          )}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      {edit && (
        <button
          type="button"
          onClick={() => {
            const label = `Grupo ${definition.groups.length + 1}`
            const id = uniqueSlug(
              label,
              new Set(definition.groups.map((g) => g.id)),
            )
            edit((d) => addGroupWithLabel(d, label), {
              label: '+ grupo',
              selection: { kind: 'group', groupId: id },
            })
          }}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-(--color-line-strong) text-sm text-(--color-ink-soft) hover:bg-(--color-surface-2)"
        >
          <Plus size={14} aria-hidden /> Grupo
        </button>
      )}
    </div>
  )
}
