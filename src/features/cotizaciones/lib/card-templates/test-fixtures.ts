import type {
  Cell,
  Group,
  ItemRow,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

/**
 * Definición mínima y VÁLIDA (pasaría `validateCardDefinition`) para los
 * tests de `edit-ops`, `history` y `editor-diagnostics` — no es una de las
 * tres semillas reales (esas son del renderer, `lib/card-templates/seed/*`,
 * y layout.test.ts ya las reusa para lo que necesita fidelidad byte a byte
 * con el golden). Estos tests sólo necesitan una forma válida y chica para
 * probar la MUTACIÓN, no el resultado visual.
 */
export function minimalCardDefinition(
  overrides: Partial<QuoteCardDefinition> = {},
): QuoteCardDefinition {
  return {
    schema: 1,
    source: 'usa',
    width: 960,
    fontFamily: 'Arial, Helvetica, sans-serif',
    grid: 'line',
    palette: { line: '#1a1a1a', cream: '#ffffff', ink: '#111111' },
    columns: [
      { id: 'label', width: 480, label: 'Concepto' },
      { id: 'value', width: 480, label: 'Monto' },
    ],
    styles: {
      body: {
        bg: 'cream',
        fg: 'ink',
        fontSize: 14,
        fontWeight: 400,
        align: 'left',
        padding: [5, 10],
      },
    },
    lookups: {},
    header: [],
    groups: [],
    totals: { rows: [], aside: [] },
    footer: [],
    ...overrides,
  }
}

export function textCell(text: string, span: Cell['span'] = 'all'): Cell {
  return { span, style: 'body', content: { kind: 'text', text } }
}

export function blankItemRow(id: string, columnIds: string[]): ItemRow {
  return {
    id,
    cells: Object.fromEntries(
      columnIds.map((c) => [c, { content: { kind: 'blank' as const } }]),
    ),
    hideWhen: [],
  }
}

export function makeGroup(
  id: string,
  rows: ItemRow[] = [],
  overrides: Partial<Group> = {},
): Group {
  return { id, rows, aside: [], hideWhenEmpty: true, ...overrides }
}
