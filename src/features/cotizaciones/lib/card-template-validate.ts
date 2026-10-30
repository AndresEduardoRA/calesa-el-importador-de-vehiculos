import type {
  Cell,
  CellStyle,
  Content,
  FixedRow,
  Group,
  HideRule,
  ItemRow,
  QuoteCardColumn,
  QuoteCardDefinition,
} from '@/features/share/quote-card-definition'
import type { ImportSource } from '@/types/database'

/**
 * Capa 1 de validación (docs/plantillas-cotizacion.md §9.1): corre en el
 * editor mientras se escribe y de nuevo en la action antes de llamar a la
 * RPC. Es la única capa que entiende la definición ENTERA — la simulación de
 * grilla completa (colSpan/rowSpan) vive acá y sólo acá; la capa SQL
 * (`validate_quote_card_definition`) deliberadamente no la reimplementa
 * (§9.2).
 */
export interface CardDefinitionValidation {
  /** No vacío ⇒ la definición no puede publicarse. */
  errors: string[]
  /** No bloquean — límites blandos (§9.1). */
  warnings: string[]
}

const FONT_SIZE_MIN = 10
const FONT_SIZE_MAX = 28
const FONT_WEIGHTS = [400, 700, 800, 900] as const
const MAX_ITEM_ROWS_SOFT = 40
const MAX_CELL_TEXT_SOFT = 200
// Exactamente 6 dígitos, igual que `validate_quote_card_definition` (§9.2).
// Hasta la etapa 6 esto aceptaba también 3 dígitos, para reproducir bit a bit
// el `color: '#111'` literal de las tres tarjetas legadas en la semilla TS
// (que la migración/el seed SQL ya escribían `#111111`). Con las tres
// tarjetas legadas borradas (§7.3) la paridad byte a byte dejó de importar, y
// la semilla TS se normalizó a `#111111` — ver docs/plantillas-cotizacion.md
// §7.2.
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/

export function validateCardDefinition(
  definition: QuoteCardDefinition,
  allowedVariables: readonly string[],
  expectedSource?: ImportSource,
): CardDefinitionValidation {
  const errors: string[] = []
  const warnings: string[] = []
  const allowed = new Set(allowedVariables)

  if (definition.schema !== 1) {
    errors.push('schema debe ser 1')
  }
  if (expectedSource != null && definition.source !== expectedSource) {
    errors.push(
      `definition.source (${definition.source}) no coincide con el origen esperado (${expectedSource})`,
    )
  }

  validateColumns(definition, errors)
  validatePalette(definition, errors)

  const colorTokens = new Set(Object.keys(definition.palette))
  const styleIds = new Set(Object.keys(definition.styles))

  if (!colorTokens.has(definition.grid)) {
    errors.push(`grid referencia un color desconocido: ${definition.grid}`)
  }

  for (const [styleId, style] of Object.entries(definition.styles)) {
    validateStyle(styleId, style, colorTokens, errors)
  }

  const checkVariable = (variable: string, where: string) => {
    if (!allowed.has(variable)) {
      errors.push(`variable fuera del catálogo (${where}): ${variable}`)
    }
  }
  const checkStyle = (styleId: string, where: string) => {
    if (!styleIds.has(styleId)) {
      errors.push(`style desconocido (${where}): ${styleId}`)
    }
  }
  const checkColorToken = (token: string | undefined, where: string) => {
    if (token != null && !colorTokens.has(token)) {
      errors.push(`color desconocido (${where}): ${token}`)
    }
  }
  const checkHideRule = (rule: HideRule, where: string) => {
    checkVariable(rule.variable, where)
  }
  const checkContent = (content: Content, where: string) => {
    if (content.kind === 'value') {
      checkVariable(content.variable, where)
    }
    if (content.kind === 'text' && content.text.length > MAX_CELL_TEXT_SOFT) {
      warnings.push(
        `texto largo en ${where} (${content.text.length} caracteres)`,
      )
    }
  }

  for (const [name, lookup] of Object.entries(definition.lookups)) {
    checkVariable(lookup.by, `lookups.${name}.by`)
  }

  const checkFixedCell = (cell: Cell, where: string) => {
    checkStyle(cell.style, where)
    checkColorToken(cell.override?.bg, `${where}.override.bg`)
    checkColorToken(cell.override?.fg, `${where}.override.fg`)
    checkContent(cell.content, where)
  }

  // Valida celdas/hideWhen de una `FixedRow`, sin exigir que sus `span` por sí
  // solos cubran la grilla entera: eso es correcto para header/footer (que no
  // tienen `aside`), pero NO para las filas de `totals` — esas cubren sólo
  // `label`/`value` a propósito, y el resto lo cubre `totals.aside` con
  // `rowSpan: 'block'` sobre el bloque completo (§3.1). Por eso
  // `checkFixedRowCells` es la mitad reusable y `checkFixedRow` (que sí exige
  // cobertura fila por fila) es sólo para header/footer; `totals.rows` se
  // valida con `checkFixedRowCells` + la cobertura agregada de
  // `checkBlockCoverage` más abajo, nunca con las dos cosas por separado —
  // hacerlo con las dos marca "columna descubierta" en cada fila de totals,
  // aunque el `aside` la cubra (bug real, encontrado corriendo esto contra
  // las semillas v1 en la etapa 4).
  const checkFixedRowCells = (row: FixedRow, where: string) => {
    row.hideWhen?.forEach((rule, i) =>
      checkHideRule(rule, `${where}.hideWhen[${i}]`),
    )
    row.cells.forEach((cell, i) => checkFixedCell(cell, `${where}.cells[${i}]`))
  }
  const checkFixedRow = (row: FixedRow, where: string) => {
    checkFixedRowCells(row, where)
    checkRowCoverage(
      definition.columns,
      row.cells.map((c) => c.span),
      `${where}`,
      errors,
    )
  }

  definition.header.forEach((row, i) => checkFixedRow(row, `header[${i}]`))
  definition.footer.forEach((row, i) => checkFixedRow(row, `footer[${i}]`))

  let totalItemRows = 0
  if (definition.groups.length > 20) {
    errors.push(`demasiados grupos (${definition.groups.length}, máximo 20)`)
  }
  definition.groups.forEach((group, gi) => {
    validateGroup(group, gi, definition.columns, {
      checkVariable,
      checkStyle,
      checkColorToken,
      checkHideRule,
      checkContent,
      errors,
    })
    totalItemRows += group.rows.length
  })
  if (totalItemRows > MAX_ITEM_ROWS_SOFT) {
    warnings.push(
      `muchas filas de ítem en total (${totalItemRows}, sugerido ≤ ${MAX_ITEM_ROWS_SOFT})`,
    )
  }

  definition.totals.rows.forEach((row, i) =>
    checkFixedRowCells(row, `totals.rows[${i}]`),
  )
  definition.totals.aside.forEach((cell, i) =>
    checkFixedCell(cell, `totals.aside[${i}]`),
  )
  checkBlockCoverage(
    definition.columns,
    definition.totals.rows.map((r) => r.cells.map((c) => c.span)),
    definition.totals.aside.map((c) => c.span),
    'totals',
    errors,
  )

  return { errors, warnings }
}

function validateColumns(
  definition: QuoteCardDefinition,
  errors: string[],
): void {
  if (definition.columns.length === 0) {
    errors.push('columns no puede estar vacío')
    return
  }
  if (definition.columns.length > 12) {
    errors.push(`demasiadas columnas (${definition.columns.length}, máximo 12)`)
  }
  const ids = new Set<string>()
  let sum = 0
  for (const col of definition.columns) {
    if (ids.has(col.id)) {
      errors.push(`id de columna duplicado: ${col.id}`)
    }
    ids.add(col.id)
    if (!Number.isInteger(col.width) || col.width <= 0) {
      errors.push(`ancho de columna inválido en ${col.id}: ${col.width}`)
    }
    sum += col.width
  }
  if (sum !== definition.width) {
    const diff = definition.width - sum
    errors.push(
      `Σ columns.width (${sum}) distinto de width (${definition.width}) — ${diff > 0 ? 'faltan' : 'sobran'} ${Math.abs(diff)}px`,
    )
  }
}

function validatePalette(
  definition: QuoteCardDefinition,
  errors: string[],
): void {
  for (const [token, hex] of Object.entries(definition.palette)) {
    if (!HEX_COLOR_RE.test(hex)) {
      errors.push(`Color inválido en palette.${token}: ${hex}`)
    }
  }
}

function validateStyle(
  styleId: string,
  style: CellStyle,
  colorTokens: Set<string>,
  errors: string[],
): void {
  if (!colorTokens.has(style.bg)) {
    errors.push(
      `styles.${styleId}.bg referencia un color desconocido: ${style.bg}`,
    )
  }
  if (!colorTokens.has(style.fg)) {
    errors.push(
      `styles.${styleId}.fg referencia un color desconocido: ${style.fg}`,
    )
  }
  if (style.fontSize < FONT_SIZE_MIN || style.fontSize > FONT_SIZE_MAX) {
    errors.push(
      `styles.${styleId}.fontSize fuera de rango (${style.fontSize}, ${FONT_SIZE_MIN}-${FONT_SIZE_MAX})`,
    )
  }
  if (!(FONT_WEIGHTS as readonly number[]).includes(style.fontWeight)) {
    errors.push(`styles.${styleId}.fontWeight inválido: ${style.fontWeight}`)
  }
  if (
    style.borderWidth != null &&
    (!Number.isInteger(style.borderWidth) ||
      style.borderWidth < 0 ||
      style.borderWidth > 6)
  ) {
    errors.push(
      `styles.${styleId}.borderWidth fuera de rango (${style.borderWidth}, 0-6)`,
    )
  }
}

interface GroupValidators {
  checkVariable: (variable: string, where: string) => void
  checkStyle: (styleId: string, where: string) => void
  checkColorToken: (token: string | undefined, where: string) => void
  checkHideRule: (rule: HideRule, where: string) => void
  checkContent: (content: Content, where: string) => void
  errors: string[]
}

function validateGroup(
  group: Group,
  gi: number,
  columns: QuoteCardColumn[],
  v: GroupValidators,
): void {
  const where = `groups[${gi}]`
  group.aside.forEach((cell, i) => {
    v.checkStyle(cell.style, `${where}.aside[${i}]`)
    v.checkColorToken(cell.override?.bg, `${where}.aside[${i}].override.bg`)
    v.checkColorToken(cell.override?.fg, `${where}.aside[${i}].override.fg`)
    v.checkContent(cell.content, `${where}.aside[${i}]`)
  })
  v.checkColorToken(group.band, `${where}.band`)

  const rowSpans = group.rows.map((row) =>
    columns
      .filter((c) => c.id in row.cells)
      .map((c) => [c.id, c.id] as [string, string]),
  )
  checkBlockCoverage(
    columns,
    rowSpans,
    group.aside.map((c) => c.span),
    where,
    v.errors,
  )

  group.rows.forEach((row: ItemRow, ri) => {
    const rowWhere = `${where}.rows[${ri}]`
    row.hideWhen.forEach((rule, i) =>
      v.checkHideRule(rule, `${rowWhere}.hideWhen[${i}]`),
    )
    for (const [colId, itemCell] of Object.entries(row.cells)) {
      v.checkColorToken(
        itemCell.override?.bg,
        `${rowWhere}.cells.${colId}.override.bg`,
      )
      v.checkColorToken(
        itemCell.override?.fg,
        `${rowWhere}.cells.${colId}.override.fg`,
      )
      v.checkContent(itemCell.content, `${rowWhere}.cells.${colId}`)
    }
  })
}

/** Índice [desde,hasta] de un `span`, o `null` si nombra una columna inexistente. */
function spanRange(
  columns: QuoteCardColumn[],
  span: [string, string] | 'all',
): [number, number] | null {
  if (span === 'all') {
    return [0, columns.length - 1]
  }
  const from = columns.findIndex((c) => c.id === span[0])
  const to = columns.findIndex((c) => c.id === span[1])
  if (from === -1 || to === -1) {
    return null
  }
  return from <= to ? [from, to] : [to, from]
}

/** Simulación de grilla de una única fila (header/footer/totals): la unión de
 *  spans tiene que cubrir cada columna exactamente una vez. */
function checkRowCoverage(
  columns: QuoteCardColumn[],
  spans: Array<[string, string] | 'all'>,
  where: string,
  errors: string[],
): void {
  const occupancy = new Array(columns.length).fill(0) as number[]
  for (const span of spans) {
    const range = spanRange(columns, span)
    if (range == null) {
      errors.push(`${where}: span referencia una columna inexistente`)
      continue
    }
    for (let i = range[0]; i <= range[1]; i++) {
      occupancy[i]!++
    }
  }
  occupancy.forEach((count, i) => {
    if (count === 0) {
      errors.push(`${where}: columna descubierta (${columns[i]!.id})`)
    } else if (count > 1) {
      errors.push(`${where}: columna pisada dos veces (${columns[i]!.id})`)
    }
  })
}

/** Simulación de grilla de un grupo/bloque: cada fila, más el `aside` con
 *  `rowSpan: 'block'`, tiene que cubrir cada columna exactamente una vez. */
function checkBlockCoverage(
  columns: QuoteCardColumn[],
  rowSpansList: Array<Array<[string, string] | 'all'>>,
  asideSpans: Array<[string, string] | 'all'>,
  where: string,
  errors: string[],
): void {
  rowSpansList.forEach((rowSpans, ri) => {
    checkRowCoverage(
      columns,
      [...rowSpans, ...asideSpans],
      `${where}.rows[${ri}] (con aside)`,
      errors,
    )
  })
}
