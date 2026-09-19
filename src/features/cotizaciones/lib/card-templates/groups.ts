import type {
  Cell,
  ColumnId,
  Group,
  ItemRow,
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

// ─────────────────────────────────────────────────────────────────────────
// Mutaciones de `groups`/`rows` para el editor visual. Un grupo nuevo nace
// con `aside: []` a propósito: así TODAS las columnas son "columnas de
// ítem" (cada fila lleva una celda por columna, en vez de que dos o tres
// queden cubiertas por un aside con rowSpan que el admin todavía no armó) —
// sigue siendo una grilla válida sin que el editor tenga que adivinar cuáles
// columnas son "de tipo de cambio/plazo" para un grupo que recién se crea.
// El admin puede vaciar celdas a `blank` y armar un aside después, a mano,
// desde el panel del grupo.
// ─────────────────────────────────────────────────────────────────────────

function columnIndex(columns: QuoteCardColumn[], id: string): number {
  return columns.findIndex((c) => c.id === id)
}

/** Ids de columna que un `aside` ya cubre (con su span), para no pedirle al
 *  admin una celda de ítem redundante en esas columnas. */
export function asideCoveredColumnIds(
  columns: QuoteCardColumn[],
  aside: Cell[],
): Set<ColumnId> {
  const covered = new Set<ColumnId>()
  for (const cell of aside) {
    if (cell.span === 'all') {
      columns.forEach((c) => covered.add(c.id))
      continue
    }
    const from = columnIndex(columns, cell.span[0])
    const to = columnIndex(columns, cell.span[1])
    if (from === -1 || to === -1) {
      continue
    }
    const [lo, hi] = from <= to ? [from, to] : [to, from]
    for (let i = lo; i <= hi; i++) {
      covered.add(columns[i]!.id)
    }
  }
  return covered
}

/** Columnas que una fila de ítem de este grupo tiene que declarar. */
export function itemColumnsOfGroup(
  definition: QuoteCardDefinition,
  group: Group,
): QuoteCardColumn[] {
  const covered = asideCoveredColumnIds(definition.columns, group.aside)
  return definition.columns.filter((c) => !covered.has(c.id))
}

export function blankRowCells(columns: QuoteCardColumn[]): ItemRow['cells'] {
  return Object.fromEntries(
    columns.map((c) => [c.id, { content: { kind: 'blank' as const } }]),
  )
}

export function addGroup(
  definition: QuoteCardDefinition,
  group: Omit<Group, 'aside' | 'rows'>,
): QuoteCardDefinition {
  const newGroup: Group = { ...group, aside: [], rows: [] }
  return { ...definition, groups: [...definition.groups, newGroup] }
}

export function removeGroup(
  definition: QuoteCardDefinition,
  groupId: string,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.filter((g) => g.id !== groupId),
  }
}

export function moveGroup(
  definition: QuoteCardDefinition,
  groupId: string,
  direction: 'up' | 'down',
): QuoteCardDefinition {
  const groups = [...definition.groups]
  const i = groups.findIndex((g) => g.id === groupId)
  const j = direction === 'up' ? i - 1 : i + 1
  if (i === -1 || j < 0 || j >= groups.length) {
    return definition
  }
  ;[groups[i], groups[j]] = [groups[j]!, groups[i]!]
  return { ...definition, groups }
}

/** La versión "arrastrar" de `moveGroup` — mismo criterio que
 *  `moveItemRowToIndex` (§4.f, commit 9 de §14): una posición arbitraria,
 *  un solo paso. */
export function moveGroupToIndex(
  definition: QuoteCardDefinition,
  groupId: string,
  targetIndex: number,
): QuoteCardDefinition {
  const groups = [...definition.groups]
  const i = groups.findIndex((g) => g.id === groupId)
  if (i === -1) {
    return definition
  }
  const [moved] = groups.splice(i, 1)
  if (!moved) {
    return definition
  }
  const clamped = Math.max(0, Math.min(targetIndex, groups.length))
  // Soltar en el lugar (§4.f, §5: "no gasta paso"): la MISMA referencia,
  // para que `history.ts` (que decide por `===`) no empuje nada.
  if (clamped === i) {
    return definition
  }
  groups.splice(clamped, 0, moved)
  return { ...definition, groups }
}

export function updateGroup(
  definition: QuoteCardDefinition,
  groupId: string,
  patch: Partial<Group>,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((g) =>
      g.id === groupId ? { ...g, ...patch } : g,
    ),
  }
}

export function addItemRow(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) => {
      if (group.id !== groupId) {
        return group
      }
      const columns = itemColumnsOfGroup(definition, group)
      const row: ItemRow = {
        id: rowId,
        cells: blankRowCells(columns),
        hideWhen: [],
      }
      return { ...group, rows: [...group.rows, row] }
    }),
  }
}

export function removeItemRow(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) =>
      group.id === groupId
        ? { ...group, rows: group.rows.filter((r) => r.id !== rowId) }
        : group,
    ),
  }
}

export function moveItemRow(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
  direction: 'up' | 'down',
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) => {
      if (group.id !== groupId) {
        return group
      }
      const rows = [...group.rows]
      const i = rows.findIndex((r) => r.id === rowId)
      const j = direction === 'up' ? i - 1 : i + 1
      if (i === -1 || j < 0 || j >= rows.length) {
        return group
      }
      ;[rows[i], rows[j]] = [rows[j]!, rows[i]!]
      return { ...group, rows }
    }),
  }
}

/** Arrastrar ⠿ (§4.f, commit 9 de §14): a diferencia de `moveItemRow` (un
 *  paso), reordena a una posición arbitraria de una sola vez — lo que hace
 *  falta para que soltar el mouse sea UN solo paso de historial (§5), no
 *  tantos como filas cruzó el puntero. `targetIndex` es la posición en el
 *  arreglo YA SIN la fila movida (mismo criterio de `Array.splice` que
 *  `useFlowDragGroup`, el precedente de arrastre del repo); se recorta a
 *  `[0, rows.length]`. Sin cambios (id inexistente, mismo índice) devuelve
 *  la MISMA referencia. */
export function moveItemRowToIndex(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
  targetIndex: number,
): QuoteCardDefinition {
  const group = definition.groups.find((g) => g.id === groupId)
  const i = group?.rows.findIndex((r) => r.id === rowId) ?? -1
  if (!group || i === -1) {
    return definition
  }
  const rows = [...group.rows]
  const [moved] = rows.splice(i, 1)
  if (!moved) {
    return definition
  }
  const clamped = Math.max(0, Math.min(targetIndex, rows.length))
  if (clamped === i) {
    return definition
  }
  rows.splice(clamped, 0, moved)
  return {
    ...definition,
    groups: definition.groups.map((g) =>
      g.id === groupId ? { ...g, rows } : g,
    ),
  }
}

export function updateItemRow(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
  patch: Partial<ItemRow>,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) =>
      group.id === groupId
        ? {
            ...group,
            rows: group.rows.map((r) =>
              r.id === rowId ? { ...r, ...patch } : r,
            ),
          }
        : group,
    ),
  }
}
