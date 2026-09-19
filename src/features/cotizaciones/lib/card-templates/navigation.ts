import type { QuoteCardDefinition } from '@/features/share/quote-card-definition'
import {
  addressesEqual,
  parentAddress,
  type FixedSection,
  type NodeAddress,
} from './address'
import type { CardLayout, LayoutRow } from './layout'
import type { CardEditorLevel } from './keyboard'

// ─────────────────────────────────────────────────────────────────────────
// Navegación por teclado del lienzo (docs/rediseno/plantillas-tarjeta-plan.md
// §6): dado dónde está parada la selección y hacia dónde se mueve, a dónde
// va. `resolveCardEditorKey` (keyboard.ts) sólo dice QUÉ tecla se apretó — no
// sabe nada de la definición; este módulo es el que cruza esa intención con
// la tarjeta real.
//
// Dos fuentes, a propósito distintas:
//   - Fila/grupo/columna/resumen navegan sobre la DEFINICIÓN completa,
//     porque el nivel "Fila" incluye las ocultas y el nivel "Grupo" incluye
//     los grupos sin filas (§6) — cosas que `layoutOf` no emite, igual que
//     el renderer no las emite.
//   - Sólo el nivel "Celda" navega espacialmente sobre `layoutOf` (§4.a):
//     ahí sí importa qué se ve y cuánto ocupa cada `<td>`.
// ─────────────────────────────────────────────────────────────────────────

export function levelOfAddress(address: NodeAddress): CardEditorLevel {
  switch (address.kind) {
    case 'card':
      return 'summary'
    case 'column':
      return 'column'
    case 'section':
    case 'group':
      return 'group'
    case 'fixed-row':
    case 'item-row':
      return 'row'
    default:
      return 'cell'
  }
}

/** El orden de "bloques" que recorren ↑/↓ en el nivel Grupo/bloque (§6):
 *  encabezado, cada grupo (incluidos los vacíos), totales, pie — el mismo
 *  orden de DOM que `layoutOf`. */
export function blockOutline(definition: QuoteCardDefinition): NodeAddress[] {
  return [
    { kind: 'section', section: 'header' },
    ...definition.groups.map((g): NodeAddress => ({
      kind: 'group',
      groupId: g.id,
    })),
    { kind: 'section', section: 'totals' },
    { kind: 'section', section: 'footer' },
  ]
}

function fixedRowsOf(
  definition: QuoteCardDefinition,
  section: FixedSection,
): NodeAddress[] {
  const rows =
    section === 'totals' ? definition.totals.rows : definition[section]
  return rows.map((r): NodeAddress => ({
    kind: 'fixed-row',
    section,
    rowId: r.id,
  }))
}

/** Todas las filas de un bloque (§6: "incluidas las ocultas"), en orden. */
export function rowsOfBlock(
  definition: QuoteCardDefinition,
  block: NodeAddress,
): NodeAddress[] {
  if (block.kind === 'section') {
    return fixedRowsOf(definition, block.section)
  }
  if (block.kind === 'group') {
    const group = definition.groups.find((g) => g.id === block.groupId)
    return (
      group?.rows.map((r): NodeAddress => ({
        kind: 'item-row',
        groupId: block.groupId,
        rowId: r.id,
      })) ?? []
    )
  }
  return []
}

export function columnOutline(definition: QuoteCardDefinition): NodeAddress[] {
  return definition.columns.map((c): NodeAddress => ({
    kind: 'column',
    columnId: c.id,
  }))
}

/** "Atrás" = ↑ en fila/grupo, ← en columna; "adelante" = ↓ / →. */
type SequentialDirection = 'back' | 'forward'

function moveWithin(
  list: NodeAddress[],
  current: NodeAddress,
  direction: SequentialDirection,
): NodeAddress | undefined {
  const i = list.findIndex((a) => addressesEqual(a, current))
  if (i === -1) {
    return undefined
  }
  const j = direction === 'back' ? i - 1 : i + 1
  return list[j]
}

/** ↑/↓ en el nivel Fila: dentro de SU bloque, incluidas las ocultas. */
export function moveRow(
  definition: QuoteCardDefinition,
  current: NodeAddress,
  direction: 'up' | 'down',
): NodeAddress | undefined {
  const block = parentAddress(current)
  if (!block) {
    return undefined
  }
  return moveWithin(
    rowsOfBlock(definition, block),
    current,
    direction === 'up' ? 'back' : 'forward',
  )
}

/** ↑/↓ en el nivel Grupo/bloque: entre bloques, incluidos los grupos sin filas. */
export function moveBlock(
  definition: QuoteCardDefinition,
  current: NodeAddress,
  direction: 'up' | 'down',
): NodeAddress | undefined {
  return moveWithin(
    blockOutline(definition),
    current,
    direction === 'up' ? 'back' : 'forward',
  )
}

/** ←/→ en el nivel Columna. */
export function moveColumn(
  definition: QuoteCardDefinition,
  current: NodeAddress,
  direction: 'left' | 'right',
): NodeAddress | undefined {
  return moveWithin(
    columnOutline(definition),
    current,
    direction === 'left' ? 'back' : 'forward',
  )
}

/** `Enter` / "baja un nivel" (§6), fuera del nivel Celda (eso lo resuelve
 *  `resolveCardEditorKey` como `write`). */
export function enterAddress(
  definition: QuoteCardDefinition,
  layout: CardLayout,
  address: NodeAddress,
): NodeAddress | undefined {
  switch (address.kind) {
    case 'card':
      return layout.rows[0]?.cells[0]?.address
    case 'section':
    case 'group': {
      const rows = rowsOfBlock(definition, address)
      const firstRow = rows[0]
      return firstRow ? firstCellOfRow(layout, firstRow) : undefined
    }
    case 'column':
      return firstCellOfColumn(layout, address.columnId)
    case 'fixed-row':
    case 'item-row':
      return firstCellOfRow(layout, address)
    default:
      return undefined
  }
}

function findLayoutRow(
  layout: CardLayout,
  rowAddress: NodeAddress,
): LayoutRow | undefined {
  return layout.rows.find((r) => addressesEqual(r.address, rowAddress))
}

function firstCellOfRow(
  layout: CardLayout,
  rowAddress: NodeAddress,
): NodeAddress | undefined {
  return findLayoutRow(layout, rowAddress)?.cells[0]?.address
}

function firstCellOfColumn(
  layout: CardLayout,
  columnId: string,
): NodeAddress | undefined {
  for (const row of layout.rows) {
    for (const cell of row.cells) {
      if (
        cell.address.kind === 'item-cell' &&
        cell.address.columnId === columnId
      ) {
        return cell.address
      }
    }
  }
  return undefined
}

// ── Nivel Celda: espacial sobre la matriz de `layoutOf` (§4.a) ────────────

interface CellRange {
  address: NodeAddress
  colStart: number
  colEnd: number
}

function rowCellRanges(row: LayoutRow): CellRange[] {
  let col = 0
  return row.cells.map((cell) => {
    const range: CellRange = {
      address: cell.address,
      colStart: col,
      colEnd: col + cell.colSpan,
    }
    col += cell.colSpan
    return range
  })
}

/** ↑↓←→ en el nivel Celda: espacial, por la matriz de `layoutOf` — nunca por
 *  orden de lectura. Subir/bajar busca en la fila vecina la celda cuyo rango
 *  de columnas contiene la actual; si no hay ninguna (la fila vecina es más
 *  angosta ahí), se recorta al extremo más cercano. */
export function moveCellSpatially(
  layout: CardLayout,
  current: NodeAddress,
  direction: 'up' | 'down' | 'left' | 'right',
): NodeAddress | undefined {
  const rowIndex = layout.rows.findIndex((r) =>
    r.cells.some((c) => addressesEqual(c.address, current)),
  )
  if (rowIndex === -1) {
    return undefined
  }
  const ranges = rowCellRanges(layout.rows[rowIndex]!)
  const i = ranges.findIndex((r) => addressesEqual(r.address, current))
  if (i === -1) {
    return undefined
  }

  if (direction === 'left') {
    return ranges[i - 1]?.address
  }
  if (direction === 'right') {
    return ranges[i + 1]?.address
  }

  const targetRow =
    layout.rows[direction === 'up' ? rowIndex - 1 : rowIndex + 1]
  if (!targetRow) {
    return undefined
  }
  const targetRanges = rowCellRanges(targetRow)
  if (targetRanges.length === 0) {
    return undefined
  }
  const col = ranges[i]!.colStart
  const hit = targetRanges.find((r) => col >= r.colStart && col < r.colEnd)
  if (hit) {
    return hit.address
  }
  return col < targetRanges[0]!.colStart
    ? targetRanges[0]!.address
    : targetRanges[targetRanges.length - 1]!.address
}
