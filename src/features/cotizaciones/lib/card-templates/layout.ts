import type {
  CardContext,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import { resolveColSpan } from '@/features/cotizaciones/components/quote-card-template/grid'
import { shouldHideRow } from '@/features/cotizaciones/components/quote-card-template/hide-rules'
import type { FixedSection, NodeAddress } from './address'

// ─────────────────────────────────────────────────────────────────────────
// `layoutOf` recorre `definition` en el MISMO orden que `QuoteCard`
// (quote-card-template/quote-card.tsx:300-318) y reusa sus mismos helpers
// (`shouldHideRow`, `resolveColSpan`) para decidir qué se ve y cuánto ocupa
// — nunca reimplementa esa lógica. Es lo que le permite a la capa del
// editor (decisión 1 de docs/rediseno/plantillas-tarjeta-plan.md) saber qué
// dirección pintó cada `<td>` sin que el renderer emita ninguna marca.
//
// El renderer no se toca: este módulo sólo lo LEE (import de sus dos
// helpers puros) y reproduce su recorrido en un árbol de datos.
// ─────────────────────────────────────────────────────────────────────────

export interface LayoutCell {
  address: NodeAddress
  colSpan: number
  /** Ausente = 1 (sin atributo `rowSpan` en el `<td>`). */
  rowSpan?: number
}

export interface LayoutRow {
  address: NodeAddress
  cells: LayoutCell[]
}

export interface CardLayout {
  rows: LayoutRow[]
}

function fixedRowCells(
  section: FixedSection,
  rowId: string,
  cells: { span: [string, string] | 'all' }[],
  columns: QuoteCardDefinition['columns'],
): LayoutCell[] {
  return cells.map((cell, index) => ({
    address: { kind: 'fixed-cell', section, rowId, index },
    colSpan: resolveColSpan(columns, cell.span),
  }))
}

function layoutFixedSection(
  section: FixedSection,
  rows: QuoteCardDefinition['header'],
  definition: QuoteCardDefinition,
  context: CardContext,
): LayoutRow[] {
  const out: LayoutRow[] = []
  for (const row of rows) {
    if (shouldHideRow(row.hideWhen, context)) {
      continue
    }
    out.push({
      address: { kind: 'fixed-row', section, rowId: row.id },
      cells: fixedRowCells(section, row.id, row.cells, definition.columns),
    })
  }
  return out
}

function layoutGroups(
  definition: QuoteCardDefinition,
  context: CardContext,
): LayoutRow[] {
  const out: LayoutRow[] = []
  for (const group of definition.groups) {
    const visibleRows = group.rows.filter(
      (row) => !shouldHideRow(row.hideWhen, context),
    )
    if (visibleRows.length === 0) {
      continue
    }
    visibleRows.forEach((row, i) => {
      const cells: LayoutCell[] = []
      for (const col of definition.columns) {
        if (col.id in row.cells) {
          cells.push({
            address: {
              kind: 'item-cell',
              groupId: group.id,
              rowId: row.id,
              columnId: col.id,
            },
            colSpan: 1,
          })
        }
      }
      if (i === 0) {
        group.aside.forEach((cell, index) => {
          cells.push({
            address: { kind: 'group-aside', groupId: group.id, index },
            colSpan: resolveColSpan(definition.columns, cell.span),
            ...(cell.rowSpan === 'block'
              ? { rowSpan: visibleRows.length }
              : {}),
          })
        })
      }
      out.push({
        address: { kind: 'item-row', groupId: group.id, rowId: row.id },
        cells,
      })
    })
  }
  return out
}

function layoutTotals(
  definition: QuoteCardDefinition,
  context: CardContext,
): LayoutRow[] {
  const visibleRows = definition.totals.rows.filter(
    (row) => !shouldHideRow(row.hideWhen, context),
  )
  return visibleRows.map((row, i) => {
    const cells = fixedRowCells('totals', row.id, row.cells, definition.columns)
    if (i === 0) {
      definition.totals.aside.forEach((cell, index) => {
        cells.push({
          address: { kind: 'totals-aside', index },
          colSpan: resolveColSpan(definition.columns, cell.span),
          ...(cell.rowSpan === 'block' ? { rowSpan: visibleRows.length } : {}),
        })
      })
    }
    return {
      address: { kind: 'fixed-row', section: 'totals', rowId: row.id },
      cells,
    }
  })
}

/**
 * Fila por fila, en el mismo orden de DOM que `QuoteCard`: encabezado,
 * grupos (con sus celdas laterales al final de la primera fila visible),
 * totales (ídem) y pie. Un grupo sin filas visibles no aporta ninguna fila
 * — igual que el renderer, que tampoco lo emite (§3.a del plan).
 */
export function layoutOf(
  definition: QuoteCardDefinition,
  context: CardContext,
): CardLayout {
  return {
    rows: [
      ...layoutFixedSection('header', definition.header, definition, context),
      ...layoutGroups(definition, context),
      ...layoutTotals(definition, context),
      ...layoutFixedSection('footer', definition.footer, definition, context),
    ],
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Control en tiempo de ejecución (decisión 1): si `layoutOf` y el DOM no
// coinciden en cantidad de filas o de celdas por fila, la capa de selección
// se apaga en vez de arriesgarse a marcar la celda equivocada. `console.error`
// es lo que "lo dice" — el aviso en pantalla lo arma quien llama a esto
// (el lienzo, desde el commit 5).
// ─────────────────────────────────────────────────────────────────────────

export interface MatchedCell {
  address: NodeAddress
  element: HTMLTableCellElement
  colSpan: number
  rowSpan: number
}

export interface MatchedRow {
  address: NodeAddress
  cells: MatchedCell[]
}

export function matchLayoutToTable(
  layout: CardLayout,
  table: HTMLTableElement,
): MatchedRow[] | null {
  const domRows = table.rows
  if (domRows.length !== layout.rows.length) {
    console.error(
      `layoutOf: la tarjeta tiene ${domRows.length} fila(s) en el DOM pero layoutOf calculó ${layout.rows.length}; se apaga la capa de selección.`,
    )
    return null
  }
  const matched: MatchedRow[] = []
  for (let r = 0; r < layout.rows.length; r++) {
    const domRow = domRows[r]!
    const layoutRow = layout.rows[r]!
    if (domRow.cells.length !== layoutRow.cells.length) {
      console.error(
        `layoutOf: la fila ${r} tiene ${domRow.cells.length} celda(s) en el DOM pero layoutOf calculó ${layoutRow.cells.length}; se apaga la capa de selección.`,
      )
      return null
    }
    const cells: MatchedCell[] = []
    for (let c = 0; c < layoutRow.cells.length; c++) {
      const domCell = domRow.cells[c]!
      const layoutCell = layoutRow.cells[c]!
      cells.push({
        address: layoutCell.address,
        element: domCell,
        colSpan: domCell.colSpan,
        rowSpan: domCell.rowSpan,
      })
    }
    matched.push({ address: layoutRow.address, cells })
  }
  return matched
}
