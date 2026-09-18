import { itemRoleStyleId } from '@/features/cotizaciones/components/quote-card-template/grid'
import type {
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

// ─────────────────────────────────────────────────────────────────────────
// Mutaciones de `columns` para el editor visual (docs/plantillas-cotizacion.md
// §8.3). Ninguna intenta "arreglar" un span roto de header/totals/footer que
// quede afuera de la columna nueva — eso es intencional (§8.3 punto 3: "ahí
// está la parte honesta") y lo hace visible `validateCardDefinition`, que el
// admin resuelve a mano extendiendo el `span` de la celda que corresponda.
//
// Lo que SÍ hacen estas funciones, porque si no la grilla queda inválida de
// entrada y no por una elección del admin: insertar `{kind:'blank'}` en cada
// fila de ítem de cada grupo para la columna nueva (§8.3 punto 4), y sacar
// esa celda de cada fila de ítem al borrar una columna.
// ─────────────────────────────────────────────────────────────────────────

/** Estilo neutro de partida para el rol de una columna nueva — el admin lo
 *  ajusta después en el panel de estilos. */
export function defaultCellStyle(bg: string, fg: string) {
  return {
    bg,
    fg,
    fontSize: 14,
    fontWeight: 400 as const,
    align: 'left' as const,
    padding: [5, 10] as [number, number],
  }
}

export interface AddColumnOptions {
  column: QuoteCardColumn
  /** `null` = al final; si no, se inserta inmediatamente después de este id. */
  afterColumnId: string | null
  /** De qué columna existente sale el ancho de la nueva (se le resta). */
  widthSourceColumnId: string
}

export function addColumnToDefinition(
  definition: QuoteCardDefinition,
  options: AddColumnOptions,
): QuoteCardDefinition {
  const { column, afterColumnId, widthSourceColumnId } = options

  const columns = definition.columns.map((c) =>
    c.id === widthSourceColumnId ? { ...c, width: c.width - column.width } : c,
  )
  const insertAt =
    afterColumnId == null
      ? columns.length
      : columns.findIndex((c) => c.id === afterColumnId) + 1
  columns.splice(insertAt, 0, column)

  const defaultStyleId = itemRoleStyleId(column.id)
  const styles = definition.styles[defaultStyleId]
    ? definition.styles
    : {
        ...definition.styles,
        [defaultStyleId]: defaultCellStyle(
          Object.keys(definition.palette)[0] ?? 'white',
          definition.grid,
        ),
      }

  const groups = definition.groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => ({
      ...row,
      cells: {
        ...row.cells,
        [column.id]: { content: { kind: 'blank' as const } },
      },
    })),
  }))

  return { ...definition, columns, styles, groups }
}

export function removeColumnFromDefinition(
  definition: QuoteCardDefinition,
  columnId: string,
  absorbWidthIntoColumnId: string,
): QuoteCardDefinition {
  const removed = definition.columns.find((c) => c.id === columnId)
  if (!removed) {
    return definition
  }
  const columns = definition.columns
    .filter((c) => c.id !== columnId)
    .map((c) =>
      c.id === absorbWidthIntoColumnId
        ? { ...c, width: c.width + removed.width }
        : c,
    )

  const groups = definition.groups.map((group) => ({
    ...group,
    rows: group.rows.map((row) => {
      if (!(columnId in row.cells)) {
        return row
      }
      const cells = { ...row.cells }
      delete cells[columnId]
      return { ...row, cells }
    }),
  }))

  return { ...definition, columns, groups }
}
