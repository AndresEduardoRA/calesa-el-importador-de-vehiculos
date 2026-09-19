'use client'

import {
  addressesEqual,
  addressKey,
  labelOf,
  parentAddress,
  type NodeAddress,
} from '@/features/cotizaciones/lib/card-templates/address'
import {
  blockOutline,
  rowsOfBlock,
} from '@/features/cotizaciones/lib/card-templates/navigation'
import type { CardLayout } from '@/features/cotizaciones/lib/card-templates/layout'
import type {
  HideRule,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { cn } from '@/lib/utils'

/** Exportada para `structure-outline.tsx` (commit 12 de §14): el teléfono
 *  necesita el mismo motivo de ocultamiento fuera de la franja, en la lista
 *  de Estructura. */
export function describeRule(rule: HideRule): string {
  switch (rule.kind) {
    case 'zero':
      return `«${rule.variable}» vale 0`
    case 'absent':
      return `«${rule.variable}» no está en esta referencia`
    case 'flagFalse':
      return `«${rule.variable}» está en falso`
    case 'flagTrue':
      return `«${rule.variable}» está en verdadero`
  }
}

interface HiddenEntry {
  address: NodeAddress
  reason: string
}

export function rowHideWhen(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): HideRule[] | undefined {
  if (address.kind === 'fixed-row') {
    const rows =
      address.section === 'totals'
        ? definition.totals.rows
        : definition[address.section]
    return rows.find((r) => r.id === address.rowId)?.hideWhen
  }
  if (address.kind === 'item-row') {
    const group = definition.groups.find((g) => g.id === address.groupId)
    return group?.rows.find((r) => r.id === address.rowId)?.hideWhen
  }
  return undefined
}

/** Decisión 2 del plan: en vez de redibujar la tarjeta con las filas
 *  ocultas encima (eso obligaría al renderer a emitir algo que el export
 *  no emite), una franja debajo lista qué se ocultó con ESTA referencia y
 *  por qué — la tarjeta arriba sigue siendo exactamente la del export. */
export function HiddenRowsStrip({
  definition,
  layout,
  selection,
  onSelect,
}: {
  definition: QuoteCardDefinition
  layout: CardLayout
  selection: NodeAddress
  onSelect: (address: NodeAddress) => void
}) {
  const visible = new Set(layout.rows.map((r) => addressKey(r.address)))
  const entries: HiddenEntry[] = []

  for (const block of blockOutline(definition)) {
    if (block.kind === 'group') {
      const group = definition.groups.find((g) => g.id === block.groupId)
      if (group && group.rows.length === 0) {
        entries.push({
          address: block,
          reason: 'no tiene filas: no se dibuja',
        })
        continue
      }
    }
    for (const rowAddress of rowsOfBlock(definition, block)) {
      if (visible.has(addressKey(rowAddress))) {
        continue
      }
      const rules = rowHideWhen(definition, rowAddress) ?? []
      const reason =
        rules.length > 0
          ? rules.map(describeRule).join(' o ')
          : 'oculta con esta referencia'
      entries.push({ address: rowAddress, reason })
    }
  }

  if (entries.length === 0) {
    return null
  }

  return (
    <div className="space-y-1.5 rounded-lg border border-(--color-line) bg-(--color-surface) p-3 text-xs">
      <p className="font-medium text-(--color-ink-soft)">
        Ocultas con esta referencia ({entries.length})
      </p>
      <ul className="space-y-1">
        {entries.map((entry) => {
          const isSelected = addressesEqual(entry.address, selection)
          const parent = parentAddress(entry.address)
          return (
            <li key={addressKey(entry.address)}>
              <button
                type="button"
                onClick={() => onSelect(entry.address)}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded px-2 py-1 text-left',
                  isSelected
                    ? 'bg-(--color-copper-soft) text-(--color-copper-ink)'
                    : 'hover:bg-(--color-surface-2)',
                )}
              >
                <span className="badge">
                  {parent ? labelOf(definition, parent) : ''} ›{' '}
                  {labelOf(definition, entry.address)}
                </span>
                <span className="text-(--color-ink-faint)">{entry.reason}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
