import type {
  Cell,
  CellStyle,
  Content,
  FixedRow,
  ItemCell,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'
import {
  addColumnToDefinition,
  defaultCellStyle,
  removeColumnFromDefinition,
} from './columns'
import { addGroup, blankRowCells, itemColumnsOfGroup } from './groups'
import { uniqueSlug } from './ids'
import { setOptional } from './set-optional'
import type { FixedSection, NodeAddress } from './address'

// ─────────────────────────────────────────────────────────────────────────
// Todas las mutaciones de la definición que el editor de plantillas necesita
// y que `columns.ts`/`groups.ts` todavía no cubren (docs/rediseno/
// plantillas-tarjeta-plan.md §3.c, §11). Cada función es pura: recibe la
// definición y devuelve una nueva, sin tocar la de entrada. Ninguna arma un
// paso de deshacer — eso es trabajo de `history.ts`, que no sabe nada de
// estas funciones: el llamador (el hook del commit 6) aplica la mutación y
// después llama a `history.push(...)` con el resultado.
//
// La ausencia total de cambios (índice fuera de rango, id que ya no existe)
// devuelve la MISMA referencia de entrada — nunca una copia superficial
// idéntica — porque `history.ts` decide "no gastar paso" por `===`, el mismo
// criterio que ya usa `share/editor/hooks/use-editor-doc.ts`.
// ─────────────────────────────────────────────────────────────────────────

/** 20px: el `padding` horizontal por defecto es 10 + 10 (§4.b de plan). */
export const MIN_COLUMN_WIDTH = 20

function moveInArray<T>(
  items: T[],
  index: number,
  direction: 'up' | 'down',
): T[] | null {
  const j = direction === 'up' ? index - 1 : index + 1
  if (index === -1 || j < 0 || j >= items.length) {
    return null
  }
  const next = [...items]
  ;[next[index], next[j]] = [next[j]!, next[index]!]
  return next
}

// ── Columnas ────────────────────────────────────────────────────────────

export function updateColumnLabel(
  definition: QuoteCardDefinition,
  columnId: string,
  label: string,
): QuoteCardDefinition {
  const exists = definition.columns.some((c) => c.id === columnId)
  if (!exists) {
    return definition
  }
  return {
    ...definition,
    columns: definition.columns.map((c) =>
      c.id === columnId ? { ...c, label } : c,
    ),
  }
}

/**
 * Cambia el ancho de `columnId` en `deltaPx` (positivo = crece) y compensa
 * con la columna vecina: la de la derecha, o la de la izquierda si
 * `columnId` es la última (§4.c). Es la misma operación para arrastrar el
 * borde entre A y B (`resizeColumn(definition, aId, delta)`, porque A nunca
 * es la última si hay un borde a su derecha) y para `+`/`−` en el inspector.
 * El delta se recorta para que ni la columna ni su vecina bajen de
 * `MIN_COLUMN_WIDTH` — nunca hay tope superior (decisión 11 del plan).
 */
export function resizeColumn(
  definition: QuoteCardDefinition,
  columnId: string,
  deltaPx: number,
): QuoteCardDefinition {
  const columns = definition.columns
  const i = columns.findIndex((c) => c.id === columnId)
  if (i === -1 || deltaPx === 0) {
    return definition
  }
  const isLast = i === columns.length - 1
  const neighborIndex = isLast ? i - 1 : i + 1
  if (neighborIndex < 0) {
    return definition
  }
  const target = columns[i]!
  const neighbor = columns[neighborIndex]!
  const clamped =
    deltaPx > 0
      ? Math.min(deltaPx, neighbor.width - MIN_COLUMN_WIDTH)
      : -Math.min(-deltaPx, target.width - MIN_COLUMN_WIDTH)
  if (clamped === 0) {
    return definition
  }
  return {
    ...definition,
    columns: columns.map((c, idx) => {
      if (idx === i) {
        return { ...c, width: c.width + clamped }
      }
      if (idx === neighborIndex) {
        return { ...c, width: c.width - clamped }
      }
      return c
    }),
  }
}

export interface AddColumnWithLabelOptions {
  afterColumnId: string | null
  widthSourceColumnId: string
  width: number
}

/** `addColumnToDefinition` + generación de id, para el inspector (que sólo
 *  tiene la etiqueta que escribió el admin). */
export function addColumnWithLabel(
  definition: QuoteCardDefinition,
  label: string,
  options: AddColumnWithLabelOptions,
): QuoteCardDefinition {
  const id = uniqueSlug(label, new Set(definition.columns.map((c) => c.id)))
  return addColumnToDefinition(definition, {
    column: { id, label, width: options.width },
    afterColumnId: options.afterColumnId,
    widthSourceColumnId: options.widthSourceColumnId,
  })
}

export { removeColumnFromDefinition }

// ── Filas fijas (header / totals / footer) ─────────────────────────────

function sectionRows(
  definition: QuoteCardDefinition,
  section: FixedSection,
): FixedRow[] {
  return section === 'totals' ? definition.totals.rows : definition[section]
}

function withSectionRows(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rows: FixedRow[],
): QuoteCardDefinition {
  if (section === 'totals') {
    return { ...definition, totals: { ...definition.totals, rows } }
  }
  return { ...definition, [section]: rows }
}

/** El styleId de partida para una fila/celda nueva: el primero que declare
 *  la plantilla, como ya hace `fixed-rows-panel.tsx:65` — nunca inventa un
 *  estilo, el admin lo ajusta después desde el rol. */
function firstStyleIdOrFallback(definition: QuoteCardDefinition): string {
  return Object.keys(definition.styles)[0] ?? 'blank'
}

export function moveFixedRow(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  direction: 'up' | 'down',
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const moved = moveInArray(
    rows,
    rows.findIndex((r) => r.id === rowId),
    direction,
  )
  return moved ? withSectionRows(definition, section, moved) : definition
}

/** La versión "arrastrar" de `moveFixedRow` — mismo criterio que
 *  `moveItemRowToIndex` de `groups.ts` (§4.f, commit 9 de §14): una
 *  posición arbitraria, un solo paso. */
export function moveFixedRowToIndex(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  targetIndex: number,
): QuoteCardDefinition {
  const rows = [...sectionRows(definition, section)]
  const i = rows.findIndex((r) => r.id === rowId)
  if (i === -1) {
    return definition
  }
  const [moved] = rows.splice(i, 1)
  if (!moved) {
    return definition
  }
  const clamped = Math.max(0, Math.min(targetIndex, rows.length))
  if (clamped === i) {
    return definition
  }
  rows.splice(clamped, 0, moved)
  return withSectionRows(definition, section, rows)
}

export function removeFixedRow(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const next = rows.filter((r) => r.id !== rowId)
  return next.length === rows.length
    ? definition
    : withSectionRows(definition, section, next)
}

export function duplicateFixedRow(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const i = rows.findIndex((r) => r.id === rowId)
  if (i === -1) {
    return definition
  }
  const source = rows[i]!
  const id = uniqueSlug(source.id, new Set(rows.map((r) => r.id)))
  const copy: FixedRow = { ...source, id }
  const next = [...rows]
  next.splice(i + 1, 0, copy)
  return withSectionRows(definition, section, next)
}

export interface AddFixedRowOptions {
  /** `null` = al final. */
  afterRowId: string | null
  text: string
}

/** Fila nueva con una única celda `span: 'all'` de texto — igual a
 *  `fixed-rows-panel.tsx:56-70`. El admin la parte en más celdas después. */
export function addFixedRow(
  definition: QuoteCardDefinition,
  section: FixedSection,
  options: AddFixedRowOptions,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const id = uniqueSlug(options.text, new Set(rows.map((r) => r.id)))
  const cell: Cell = {
    span: 'all',
    style: firstStyleIdOrFallback(definition),
    content: { kind: 'text', text: options.text },
  }
  const row: FixedRow = { id, cells: [cell] }
  const insertAt =
    options.afterRowId == null
      ? rows.length
      : rows.findIndex((r) => r.id === options.afterRowId) + 1
  const next = [...rows]
  next.splice(insertAt, 0, row)
  return withSectionRows(definition, section, next)
}

export function updateFixedRowHideWhen(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  hideWhen: FixedRow['hideWhen'],
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const next = rows.map((r) =>
    r.id === rowId ? setOptional(r, 'hideWhen', hideWhen) : r,
  )
  return withSectionRows(definition, section, next)
}

export function addFixedCell(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  cell: Cell,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const next = rows.map((r) =>
    r.id === rowId ? { ...r, cells: [...r.cells, cell] } : r,
  )
  return withSectionRows(definition, section, next)
}

export function removeFixedCell(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  index: number,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const next = rows.map((r) =>
    r.id === rowId ? { ...r, cells: r.cells.filter((_, i) => i !== index) } : r,
  )
  return withSectionRows(definition, section, next)
}

export function updateFixedCell(
  definition: QuoteCardDefinition,
  section: FixedSection,
  rowId: string,
  index: number,
  patch: Partial<Cell>,
): QuoteCardDefinition {
  const rows = sectionRows(definition, section)
  const next = rows.map((r) =>
    r.id === rowId
      ? {
          ...r,
          cells: r.cells.map((c, i) => (i === index ? { ...c, ...patch } : c)),
        }
      : r,
  )
  return withSectionRows(definition, section, next)
}

// ── Celdas laterales de totales ────────────────────────────────────────

export function addTotalsAsideCell(
  definition: QuoteCardDefinition,
  cell: Cell,
): QuoteCardDefinition {
  return {
    ...definition,
    totals: { ...definition.totals, aside: [...definition.totals.aside, cell] },
  }
}

export function removeTotalsAsideCell(
  definition: QuoteCardDefinition,
  index: number,
): QuoteCardDefinition {
  return {
    ...definition,
    totals: {
      ...definition.totals,
      aside: definition.totals.aside.filter((_, i) => i !== index),
    },
  }
}

export function updateTotalsAsideCell(
  definition: QuoteCardDefinition,
  index: number,
  patch: Partial<Cell>,
): QuoteCardDefinition {
  return {
    ...definition,
    totals: {
      ...definition.totals,
      aside: definition.totals.aside.map((c, i) =>
        i === index ? { ...c, ...patch } : c,
      ),
    },
  }
}

/** Celda lateral nueva por defecto: banda en la primera columna, con
 *  `rowSpan: 'block'` — igual a `groups-panel.tsx` (`addAsideCell`). */
export function defaultAsideCell(definition: QuoteCardDefinition): Cell {
  const firstColumnId = definition.columns[0]?.id ?? ''
  return {
    span: [firstColumnId, firstColumnId],
    rowSpan: 'block',
    style: firstStyleIdOrFallback(definition),
    content: { kind: 'text', text: '' },
  }
}

// ── Grupos ──────────────────────────────────────────────────────────────

/** `afterGroupId` nace `null` (al final, como ya hacía el panel de hoy);
 *  el inspector de un grupo lo pasa para "+ Grupo debajo» (§4.c). */
export function addGroupWithLabel(
  definition: QuoteCardDefinition,
  label: string,
  afterGroupId: string | null = null,
): QuoteCardDefinition {
  const id = uniqueSlug(label, new Set(definition.groups.map((g) => g.id)))
  const added = addGroup(definition, { id, hideWhenEmpty: true })
  if (afterGroupId == null) {
    return added
  }
  const newGroup = added.groups[added.groups.length - 1]!
  const withoutNew = added.groups.slice(0, -1)
  const afterIndex = withoutNew.findIndex((g) => g.id === afterGroupId)
  const insertAt = afterIndex === -1 ? withoutNew.length : afterIndex + 1
  const groups = [...withoutNew]
  groups.splice(insertAt, 0, newGroup)
  return { ...added, groups }
}

export function duplicateGroup(
  definition: QuoteCardDefinition,
  groupId: string,
): QuoteCardDefinition {
  const i = definition.groups.findIndex((g) => g.id === groupId)
  if (i === -1) {
    return definition
  }
  const source = definition.groups[i]!
  const id = uniqueSlug(source.id, new Set(definition.groups.map((g) => g.id)))
  // Los ids de fila sólo tienen que ser únicos DENTRO de su grupo (§4.b): la
  // copia vive en un grupo con id propio, así que conservar los mismos ids
  // de fila no colisiona con nada.
  const copy = {
    ...source,
    id,
    rows: source.rows.map((r) => ({ ...r, cells: { ...r.cells } })),
  }
  const groups = [...definition.groups]
  groups.splice(i + 1, 0, copy)
  return { ...definition, groups }
}

export function addGroupAsideCell(
  definition: QuoteCardDefinition,
  groupId: string,
  cell: Cell,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((g) =>
      g.id === groupId ? { ...g, aside: [...g.aside, cell] } : g,
    ),
  }
}

export function removeGroupAsideCell(
  definition: QuoteCardDefinition,
  groupId: string,
  index: number,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((g) =>
      g.id === groupId
        ? { ...g, aside: g.aside.filter((_, i) => i !== index) }
        : g,
    ),
  }
}

export function updateGroupAsideCell(
  definition: QuoteCardDefinition,
  groupId: string,
  index: number,
  patch: Partial<Cell>,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((g) =>
      g.id === groupId
        ? {
            ...g,
            aside: g.aside.map((c, i) =>
              i === index ? { ...c, ...patch } : c,
            ),
          }
        : g,
    ),
  }
}

/** Fila de ítem nueva, para insertar DEBAJO de una fila puntual (a
 *  diferencia de `groups.ts#addItemRow`, que siempre agrega al final). */
export function addItemRowAfter(
  definition: QuoteCardDefinition,
  groupId: string,
  afterRowId: string | null,
  rowId: string,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) => {
      if (group.id !== groupId) {
        return group
      }
      const columns = itemColumnsOfGroup(definition, group)
      const row = { id: rowId, cells: blankRowCells(columns), hideWhen: [] }
      const insertAt =
        afterRowId == null
          ? group.rows.length
          : group.rows.findIndex((r) => r.id === afterRowId) + 1
      const rows = [...group.rows]
      rows.splice(insertAt, 0, row)
      return { ...group, rows }
    }),
  }
}

export function duplicateItemRow(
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
      const i = group.rows.findIndex((r) => r.id === rowId)
      if (i === -1) {
        return group
      }
      const source = group.rows[i]!
      const id = uniqueSlug(source.id, new Set(group.rows.map((r) => r.id)))
      const copy = { ...source, id, cells: { ...source.cells } }
      const rows = [...group.rows]
      rows.splice(i + 1, 0, copy)
      return { ...group, rows }
    }),
  }
}

export function updateItemCell(
  definition: QuoteCardDefinition,
  groupId: string,
  rowId: string,
  columnId: string,
  patch: Partial<ItemCell>,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) => {
      if (group.id !== groupId) {
        return group
      }
      return {
        ...group,
        rows: group.rows.map((row) => {
          if (row.id !== rowId || !(columnId in row.cells)) {
            return row
          }
          return {
            ...row,
            cells: {
              ...row.cells,
              [columnId]: { ...row.cells[columnId]!, ...patch },
            },
          }
        }),
      }
    }),
  }
}

// ── Paleta y líneas ──────────────────────────────────────────────────────

export function addPaletteColor(
  definition: QuoteCardDefinition,
  label: string,
  hex: `#${string}`,
): QuoteCardDefinition {
  const token = uniqueSlug(label, new Set(Object.keys(definition.palette)))
  return { ...definition, palette: { ...definition.palette, [token]: hex } }
}

export function setPaletteColor(
  definition: QuoteCardDefinition,
  token: string,
  hex: `#${string}`,
): QuoteCardDefinition {
  if (!(token in definition.palette)) {
    return definition
  }
  return { ...definition, palette: { ...definition.palette, [token]: hex } }
}

/** No reasigna las celdas/estilos que usaban `token`: lo atrapa
 *  `validateCardDefinition` ("color desconocido"), mismo criterio que
 *  `palette-panel.tsx#removeColor` hoy. */
export function removePaletteColor(
  definition: QuoteCardDefinition,
  token: string,
): QuoteCardDefinition {
  if (!(token in definition.palette)) {
    return definition
  }
  const palette = { ...definition.palette }
  delete palette[token]
  return { ...definition, palette }
}

export function setGridColor(
  definition: QuoteCardDefinition,
  token: string,
): QuoteCardDefinition {
  return definition.grid === token ? definition : { ...definition, grid: token }
}

// ── Mutar una celda cualquiera por su dirección (§4.c del inspector) ──────
//
// El inspector edita `content`/`override` de CUALQUIER tipo de celda con el
// mismo `ContentSection`/`ColorsSection` — no le conviene saber si está
// parado en una `fixed-cell`, un `group-aside`, un `totals-aside` o un
// `item-cell`. Estas dos funciones toman una `NodeAddress` de celda y hacen
// el despacho una sola vez, acá.
//
// `override` es DISTINTO de `content`: es opcional
// (`exactOptionalPropertyTypes`), así que "pisar" el patch con
// `{ override: undefined }` no compila y, aunque compilara, un merge por
// spread (`{ ...cell, ...patch }`, como hacen `updateFixedCell`/
// `updateItemCell` de arriba) nunca borra una clave ausente del patch — sólo
// puede agregarla o reemplazarla. Por eso `setCellOverrideAt` no reusa esas
// funciones de merge: reconstruye la celda entera con `setOptional`, que sí
// sabe borrar la clave.

type CellAddress = Extract<
  NodeAddress,
  { kind: 'fixed-cell' | 'totals-aside' | 'group-aside' }
>

function mapPlainCellAt(
  definition: QuoteCardDefinition,
  address: CellAddress,
  map: (cell: Cell) => Cell,
): QuoteCardDefinition {
  switch (address.kind) {
    case 'fixed-cell': {
      const rows = sectionRows(definition, address.section)
      const next = rows.map((r) =>
        r.id === address.rowId
          ? {
              ...r,
              cells: r.cells.map((c, i) => (i === address.index ? map(c) : c)),
            }
          : r,
      )
      return withSectionRows(definition, address.section, next)
    }
    case 'totals-aside':
      return {
        ...definition,
        totals: {
          ...definition.totals,
          aside: definition.totals.aside.map((c, i) =>
            i === address.index ? map(c) : c,
          ),
        },
      }
    case 'group-aside':
      return {
        ...definition,
        groups: definition.groups.map((g) =>
          g.id === address.groupId
            ? {
                ...g,
                aside: g.aside.map((c, i) =>
                  i === address.index ? map(c) : c,
                ),
              }
            : g,
        ),
      }
  }
}

function mapItemCellAt(
  definition: QuoteCardDefinition,
  address: Extract<NodeAddress, { kind: 'item-cell' }>,
  map: (cell: ItemCell) => ItemCell,
): QuoteCardDefinition {
  return {
    ...definition,
    groups: definition.groups.map((group) => {
      if (group.id !== address.groupId) {
        return group
      }
      return {
        ...group,
        rows: group.rows.map((row) => {
          if (row.id !== address.rowId || !(address.columnId in row.cells)) {
            return row
          }
          return {
            ...row,
            cells: {
              ...row.cells,
              [address.columnId]: map(row.cells[address.columnId]!),
            },
          }
        }),
      }
    }),
  }
}

/** Cambia el `content` de la celda en `address` — la misma operación para
 *  `item-cell`, `fixed-cell`, `group-aside` y `totals-aside` (`content`
 *  nunca es opcional, así que el merge por patch de las funciones de arriba
 *  alcanza; no hace falta pasar por `setOptional`). No hace nada si
 *  `address` no es una dirección de celda. */
export function setCellContentAt(
  definition: QuoteCardDefinition,
  address: NodeAddress,
  content: Content,
): QuoteCardDefinition {
  if (address.kind === 'item-cell') {
    return mapItemCellAt(definition, address, (c) => ({ ...c, content }))
  }
  if (
    address.kind === 'fixed-cell' ||
    address.kind === 'totals-aside' ||
    address.kind === 'group-aside'
  ) {
    return mapPlainCellAt(definition, address, (c) => ({ ...c, content }))
  }
  return definition
}

/** Cambia el `span` de una celda con `span` propio (`fixed-cell`,
 *  `totals-aside`, `group-aside` — `item-cell` no tiene: su columna la fija
 *  la clave de `row.cells`). Nace para el "Arreglar: ocupar toda la fila"
 *  de §10 caso 2(a): `'all'` siempre es un span válido, cualquiera sea el
 *  estado de las columnas. */
export function setCellSpanAt(
  definition: QuoteCardDefinition,
  address: NodeAddress,
  span: Cell['span'],
): QuoteCardDefinition {
  if (
    address.kind === 'fixed-cell' ||
    address.kind === 'totals-aside' ||
    address.kind === 'group-aside'
  ) {
    return mapPlainCellAt(definition, address, (c) => ({ ...c, span }))
  }
  return definition
}

/** Fija (o borra, con `undefined`) el `override` de la celda en `address`. */
export function setCellOverrideAt(
  definition: QuoteCardDefinition,
  address: NodeAddress,
  override: StyleOverride | undefined,
): QuoteCardDefinition {
  if (address.kind === 'item-cell') {
    return mapItemCellAt(definition, address, (c) =>
      setOptional(c, 'override', override),
    )
  }
  if (
    address.kind === 'fixed-cell' ||
    address.kind === 'totals-aside' ||
    address.kind === 'group-aside'
  ) {
    return mapPlainCellAt(definition, address, (c) =>
      setOptional(c, 'override', override),
    )
  }
  return definition
}

/** Quita la celda en `address` — despacho por dirección de
 *  `removeFixedCell`/`removeTotalsAsideCell`/`removeGroupAsideCell`. No hace
 *  nada para `item-cell` (una celda de ítem no se "quita": existe una por
 *  columna — lo que se vacía es su contenido, `setCellContentAt` con
 *  `{ kind: 'blank' }`). */
export function removeCellAt(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): QuoteCardDefinition {
  switch (address.kind) {
    case 'fixed-cell':
      return removeFixedCell(
        definition,
        address.section,
        address.rowId,
        address.index,
      )
    case 'totals-aside':
      return removeTotalsAsideCell(definition, address.index)
    case 'group-aside':
      return removeGroupAsideCell(definition, address.groupId, address.index)
    default:
      return definition
  }
}

// ── Estilos con nombre (roles) ───────────────────────────────────────────

export function updateStyle(
  definition: QuoteCardDefinition,
  styleId: string,
  patch: Partial<CellStyle>,
): QuoteCardDefinition {
  const style = definition.styles[styleId]
  if (!style) {
    return definition
  }
  return {
    ...definition,
    styles: { ...definition.styles, [styleId]: { ...style, ...patch } },
  }
}

/** Fija (o borra, con `undefined`) `wrap` en un rol — el ajuste de línea de
 *  §12.8, tri-estado como el esquema (`CellStyle.wrap?: boolean`): a
 *  diferencia de `updateStyle` (patch por spread, sólo para las cinco
 *  propiedades SIEMPRE presentes), acá "sin fijar" tiene que BORRAR la
 *  clave, no dejarla en `undefined` explícito. Nace para "Ajustar línea en
 *  su rol" (§10 caso 5) y para que `RoleInspector` deje de ser de sólo
 *  lectura en esa propiedad. */
export function setStyleWrap(
  definition: QuoteCardDefinition,
  styleId: string,
  wrap: boolean | undefined,
): QuoteCardDefinition {
  const style = definition.styles[styleId]
  if (!style) {
    return definition
  }
  return {
    ...definition,
    styles: {
      ...definition.styles,
      [styleId]: setOptional(style, 'wrap', wrap),
    },
  }
}

export { defaultCellStyle }
