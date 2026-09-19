import { itemRoleStyleId } from '@/features/cotizaciones/components/quote-card-template/grid'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'
import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'

/** Direcciones de toda `Cell` (header/footer/totals + laterales) que
 *  referencia este `styleId` explícitamente por `cell.style`. Las celdas de
 *  ítem NO tienen `style` propio — su rol es siempre
 *  `itemRoleStyleId(columnId)` — así que no aparecen acá: ver
 *  `itemCellAddressesForColumn`. */
export function explicitStyleAddresses(
  definition: QuoteCardDefinition,
  styleId: string,
): NodeAddress[] {
  const out: NodeAddress[] = []
  for (const section of ['header', 'footer', 'totals'] as const) {
    const rows =
      section === 'totals' ? definition.totals.rows : definition[section]
    for (const row of rows) {
      row.cells.forEach((cell, index) => {
        if (cell.style === styleId) {
          out.push({ kind: 'fixed-cell', section, rowId: row.id, index })
        }
      })
    }
  }
  definition.totals.aside.forEach((cell, index) => {
    if (cell.style === styleId) {
      out.push({ kind: 'totals-aside', index })
    }
  })
  for (const group of definition.groups) {
    group.aside.forEach((cell, index) => {
      if (cell.style === styleId) {
        out.push({ kind: 'group-aside', groupId: group.id, index })
      }
    })
  }
  return out
}

/** Direcciones de toda fila de ítem, en cualquier grupo, que declara una
 *  celda para esta columna — todas comparten el mismo rol implícito. */
export function itemCellAddressesForColumn(
  definition: QuoteCardDefinition,
  columnId: string,
): NodeAddress[] {
  const out: NodeAddress[] = []
  for (const group of definition.groups) {
    for (const row of group.rows) {
      if (columnId in row.cells) {
        out.push({
          kind: 'item-cell',
          groupId: group.id,
          rowId: row.id,
          columnId,
        })
      }
    }
  }
  return out
}

export function countItemColumnUsage(
  definition: QuoteCardDefinition,
  columnId: string,
): number {
  return itemCellAddressesForColumn(definition, columnId).length
}

export function countExplicitStyleUsage(
  definition: QuoteCardDefinition,
  styleId: string,
): number {
  return explicitStyleAddresses(definition, styleId).length
}

/** Todas las direcciones que usan un rol (§4.c: "lo usan N celdas"):
 *  explícitas + implícitas (si el id coincide con el de alguna columna). */
export function roleUsageAddresses(
  definition: QuoteCardDefinition,
  styleId: string,
): NodeAddress[] {
  const column = definition.columns.find(
    (c) => itemRoleStyleId(c.id) === styleId,
  )
  return [
    ...explicitStyleAddresses(definition, styleId),
    ...(column ? itemCellAddressesForColumn(definition, column.id) : []),
  ]
}
