import type {
  Cell,
  CellStyle,
  Content,
  FixedRow,
  Group,
  ItemCell,
  ItemRow,
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'

/**
 * Direcciones del editor de plantillas (docs/rediseno/plantillas-tarjeta-plan.md
 * §4.b) — por id, nunca por índice: después de reordenar o deshacer, una
 * dirección con índice apuntaría a otro elemento. Las celdas de una
 * `FixedRow`/las laterales no tienen id en el esquema, así que ahí la
 * dirección lleva el índice dentro de SU fila (no un índice global), que es
 * estable mientras esa fila no cambie de forma.
 */
export type FixedSection = 'header' | 'totals' | 'footer'

export type NodeAddress =
  | { kind: 'card' }
  | { kind: 'column'; columnId: string }
  | { kind: 'section'; section: FixedSection }
  | { kind: 'fixed-row'; section: FixedSection; rowId: string }
  | { kind: 'fixed-cell'; section: FixedSection; rowId: string; index: number }
  | { kind: 'totals-aside'; index: number }
  | { kind: 'group'; groupId: string }
  | { kind: 'group-aside'; groupId: string; index: number }
  | { kind: 'item-row'; groupId: string; rowId: string }
  | { kind: 'item-cell'; groupId: string; rowId: string; columnId: string }
  | { kind: 'role'; styleId: string }

/** El nodo real de la definición al que resuelve una dirección — `undefined`
 *  cuando la dirección quedó colgando (el elemento se borró). */
export type ResolvedNode =
  | { kind: 'card'; definition: QuoteCardDefinition }
  | { kind: 'column'; column: QuoteCardColumn }
  | { kind: 'section'; section: FixedSection; rows: FixedRow[] }
  | { kind: 'fixed-row'; section: FixedSection; row: FixedRow }
  | { kind: 'fixed-cell'; section: FixedSection; row: FixedRow; cell: Cell }
  | { kind: 'totals-aside'; cell: Cell }
  | { kind: 'group'; group: Group }
  | { kind: 'group-aside'; group: Group; cell: Cell }
  | { kind: 'item-row'; group: Group; row: ItemRow }
  | {
      kind: 'item-cell'
      group: Group
      row: ItemRow
      columnId: string
      cell: ItemCell
    }
  | { kind: 'role'; styleId: string; style: CellStyle }

// ── Armar / leer ─────────────────────────────────────────────────────────

/** La forma canónica de §4.b, ej. `fixed-row:header/meta`. Sirve de clave de
 *  mapa y es lo que viaja serializado con cada paso del historial (§5). */
export function addressKey(address: NodeAddress): string {
  switch (address.kind) {
    case 'card':
      return 'card'
    case 'column':
      return `column:${address.columnId}`
    case 'section':
      return `section:${address.section}`
    case 'fixed-row':
      return `fixed-row:${address.section}/${address.rowId}`
    case 'fixed-cell':
      return `fixed-cell:${address.section}/${address.rowId}/${address.index}`
    case 'totals-aside':
      return `totals-aside:${address.index}`
    case 'group':
      return `group:${address.groupId}`
    case 'group-aside':
      return `group-aside:${address.groupId}/${address.index}`
    case 'item-row':
      return `item-row:${address.groupId}/${address.rowId}`
    case 'item-cell':
      return `item-cell:${address.groupId}/${address.rowId}/${address.columnId}`
    case 'role':
      return `role:${address.styleId}`
  }
}

const FIXED_SECTIONS: readonly FixedSection[] = ['header', 'totals', 'footer']

function isFixedSection(value: string): value is FixedSection {
  return (FIXED_SECTIONS as readonly string[]).includes(value)
}

/** Inversa de `addressKey`. `undefined` si la clave no tiene una forma
 *  reconocida (dato corrupto o de otra versión del editor). */
export function parseAddressKey(key: string): NodeAddress | undefined {
  const sep = key.indexOf(':')
  if (sep === -1) {
    return key === 'card' ? { kind: 'card' } : undefined
  }
  const kind = key.slice(0, sep)
  const rest = key.slice(sep + 1)
  switch (kind) {
    case 'column':
      return rest ? { kind: 'column', columnId: rest } : undefined
    case 'section':
      return isFixedSection(rest)
        ? { kind: 'section', section: rest }
        : undefined
    case 'fixed-row': {
      const [section, rowId] = splitOnce(rest)
      return section != null && isFixedSection(section) && rowId != null
        ? { kind: 'fixed-row', section, rowId }
        : undefined
    }
    case 'fixed-cell': {
      const [section, rowId, indexStr] = splitTwice(rest)
      const index = indexStr != null ? Number(indexStr) : NaN
      return section != null &&
        isFixedSection(section) &&
        rowId != null &&
        Number.isInteger(index)
        ? { kind: 'fixed-cell', section, rowId, index }
        : undefined
    }
    case 'totals-aside': {
      const index = Number(rest)
      return Number.isInteger(index)
        ? { kind: 'totals-aside', index }
        : undefined
    }
    case 'group':
      return rest ? { kind: 'group', groupId: rest } : undefined
    case 'group-aside': {
      const [groupId, indexStr] = splitOnce(rest)
      const index = indexStr != null ? Number(indexStr) : NaN
      return groupId != null && Number.isInteger(index)
        ? { kind: 'group-aside', groupId, index }
        : undefined
    }
    case 'item-row': {
      const [groupId, rowId] = splitOnce(rest)
      return groupId != null && rowId != null
        ? { kind: 'item-row', groupId, rowId }
        : undefined
    }
    case 'item-cell': {
      const [groupId, rowId, columnId] = splitTwice(rest)
      return groupId != null && rowId != null && columnId != null
        ? { kind: 'item-cell', groupId, rowId, columnId }
        : undefined
    }
    case 'role':
      return rest ? { kind: 'role', styleId: rest } : undefined
    default:
      return undefined
  }
}

function splitOnce(s: string): [string | undefined, string | undefined] {
  const i = s.indexOf('/')
  return i === -1 ? [undefined, undefined] : [s.slice(0, i), s.slice(i + 1)]
}

function splitTwice(
  s: string,
): [string | undefined, string | undefined, string | undefined] {
  const first = s.indexOf('/')
  if (first === -1) {
    return [undefined, undefined, undefined]
  }
  const rest = s.slice(first + 1)
  const second = rest.indexOf('/')
  if (second === -1) {
    return [undefined, undefined, undefined]
  }
  return [s.slice(0, first), rest.slice(0, second), rest.slice(second + 1)]
}

export function addressesEqual(
  a: NodeAddress | undefined,
  b: NodeAddress | undefined,
): boolean {
  if (a == null || b == null) {
    return a === b
  }
  return addressKey(a) === addressKey(b)
}

// ── Padre ────────────────────────────────────────────────────────────────

/** El ancestro directo, según la tabla de §4.b. `undefined` sólo para
 *  `card`, la raíz. */
export function parentAddress(address: NodeAddress): NodeAddress | undefined {
  switch (address.kind) {
    case 'card':
      return undefined
    case 'column':
    case 'section':
    case 'group':
    case 'role':
      return { kind: 'card' }
    case 'fixed-row':
      return { kind: 'section', section: address.section }
    case 'fixed-cell':
      return {
        kind: 'fixed-row',
        section: address.section,
        rowId: address.rowId,
      }
    case 'totals-aside':
      return { kind: 'section', section: 'totals' }
    case 'group-aside':
    case 'item-row':
      return { kind: 'group', groupId: address.groupId }
    case 'item-cell':
      return {
        kind: 'item-row',
        groupId: address.groupId,
        rowId: address.rowId,
      }
  }
}

// ── Resolver ─────────────────────────────────────────────────────────────

function sectionRows(
  definition: QuoteCardDefinition,
  section: FixedSection,
): FixedRow[] {
  switch (section) {
    case 'header':
      return definition.header
    case 'totals':
      return definition.totals.rows
    case 'footer':
      return definition.footer
  }
}

/** Busca el nodo real que describe la dirección. `undefined` si ya no existe
 *  (una dirección puede quedar colgando tras deshacer o tras borrar el nodo
 *  que apuntaba). */
export function resolveAddress(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): ResolvedNode | undefined {
  switch (address.kind) {
    case 'card':
      return { kind: 'card', definition }
    case 'column': {
      const column = definition.columns.find((c) => c.id === address.columnId)
      return column ? { kind: 'column', column } : undefined
    }
    case 'section':
      return {
        kind: 'section',
        section: address.section,
        rows: sectionRows(definition, address.section),
      }
    case 'fixed-row': {
      const row = sectionRows(definition, address.section).find(
        (r) => r.id === address.rowId,
      )
      return row
        ? { kind: 'fixed-row', section: address.section, row }
        : undefined
    }
    case 'fixed-cell': {
      const row = sectionRows(definition, address.section).find(
        (r) => r.id === address.rowId,
      )
      const cell = row?.cells[address.index]
      return row && cell
        ? { kind: 'fixed-cell', section: address.section, row, cell }
        : undefined
    }
    case 'totals-aside': {
      const cell = definition.totals.aside[address.index]
      return cell ? { kind: 'totals-aside', cell } : undefined
    }
    case 'group': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      return group ? { kind: 'group', group } : undefined
    }
    case 'group-aside': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const cell = group?.aside[address.index]
      return group && cell ? { kind: 'group-aside', group, cell } : undefined
    }
    case 'item-row': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const row = group?.rows.find((r) => r.id === address.rowId)
      return group && row ? { kind: 'item-row', group, row } : undefined
    }
    case 'item-cell': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const row = group?.rows.find((r) => r.id === address.rowId)
      const cell = row?.cells[address.columnId]
      return group && row && cell
        ? {
            kind: 'item-cell',
            group,
            row,
            columnId: address.columnId,
            cell,
          }
        : undefined
    }
    case 'role': {
      const style = definition.styles[address.styleId]
      return style
        ? { kind: 'role', styleId: address.styleId, style }
        : undefined
    }
  }
}

// ── Rótulo ───────────────────────────────────────────────────────────────

const SECTION_LABEL: Record<FixedSection, string> = {
  header: 'Encabezado',
  totals: 'Totales',
  footer: 'Pie',
}

/** `'segundo-pago'` → `'Segundo pago'`. `undefined` si no queda nada
 *  legible (id vacío o hecho sólo de separadores) — el llamador cae a un
 *  rótulo posicional («Grupo 3»), como describe §4.b. */
function humanizeId(id: string): string | undefined {
  const words = id.split(/[-_]+/).filter(Boolean)
  if (words.length === 0) {
    return undefined
  }
  return [words[0], ...words.slice(1).map((w) => w.toLowerCase())]
    .join(' ')
    .replace(/^./, (c) => c.toUpperCase())
}

function contentLabel(content: Content): string {
  switch (content.kind) {
    case 'text':
      return content.text
    case 'value':
      return content.variable
    case 'logo':
      return 'Logo'
    case 'blank':
      return 'Vacío'
  }
}

/** El texto de la primera celda con contenido de texto, o `undefined` si
 *  ninguna celda de la fila es texto plano (§4.b: «el texto de su celda
 *  `label` si es texto, si no el id»). */
function firstTextContent(contents: Content[]): string | undefined {
  const textCell = contents.find((c) => c.kind === 'text')
  return textCell?.kind === 'text' ? textCell.text : undefined
}

/** El nombre visible de una dirección para migas, listas y anuncios
 *  (§4.c). Siempre devuelve algo mostrable, nunca undefined: cuando no hay
 *  nada derivable cae al id crudo. */
export function labelOf(
  definition: QuoteCardDefinition,
  address: NodeAddress,
): string {
  switch (address.kind) {
    case 'card':
      return 'Resumen'
    case 'column': {
      const column = definition.columns.find((c) => c.id === address.columnId)
      return column?.label ?? address.columnId
    }
    case 'section':
      return SECTION_LABEL[address.section]
    case 'fixed-row': {
      const row = sectionRows(definition, address.section).find(
        (r) => r.id === address.rowId,
      )
      return row
        ? (firstTextContent(row.cells.map((c) => c.content)) ?? row.id)
        : address.rowId
    }
    case 'fixed-cell': {
      const row = sectionRows(definition, address.section).find(
        (r) => r.id === address.rowId,
      )
      const cell = row?.cells[address.index]
      return cell ? contentLabel(cell.content) : `Celda ${address.index + 1}`
    }
    case 'totals-aside': {
      const cell = definition.totals.aside[address.index]
      return cell
        ? contentLabel(cell.content)
        : `Celda lateral ${address.index + 1}`
    }
    case 'group': {
      const idx = definition.groups.findIndex((g) => g.id === address.groupId)
      return humanizeId(address.groupId) ?? `Grupo ${idx === -1 ? 1 : idx + 1}`
    }
    case 'group-aside': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const cell = group?.aside[address.index]
      return cell
        ? contentLabel(cell.content)
        : `Celda lateral ${address.index + 1}`
    }
    case 'item-row': {
      const group = definition.groups.find((g) => g.id === address.groupId)
      const row = group?.rows.find((r) => r.id === address.rowId)
      return row
        ? (firstTextContent(Object.values(row.cells).map((c) => c.content)) ??
            row.id)
        : address.rowId
    }
    case 'item-cell': {
      const column = definition.columns.find((c) => c.id === address.columnId)
      return column?.label ?? address.columnId
    }
    case 'role':
      return address.styleId
  }
}
