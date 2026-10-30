// ─────────────────────────────────────────────────────────────────────────
// Contrato de PRESENTACIÓN de la tarjeta de cotización exportable.
//
// Vive en `share/` (la capa de exportar/compartir) al lado de `quote-export.ts`
// y por el mismo motivo: `cotizaciones/` lo implementa y lo consume, la
// dirección `cotizaciones → share` no se invierte. Ver
// docs/plantillas-cotizacion.md §3.
//
// Diseño (docs/plantillas-cotizacion.md §2): la plantilla decide estructura
// (columnas, grupos, filas, textos, colores); el builder de contexto decide
// qué NÚMERO es el correcto. No hay motor de expresiones: `HideRule` son
// cuatro predicados fijos, `Lookup` es una tabla, `ValueFormat` es un
// vocabulario cerrado de 5 formatos.
// ─────────────────────────────────────────────────────────────────────────

import type { ImportSource } from '@/types/database'

// ── Identificadores ─────────────────────────────────────────────────────
/** Id de columna dentro de la plantilla, ej. 'label' | 'value' | 'exchange'. */
export type ColumnId = string
/** Token de `palette`. Único lugar donde un color puede escribirse como hex. */
export type ColorToken = string
/** Nombre de un estilo definido POR la plantilla en `definition.styles`.
 *  Convención, no enum cerrado — lo cerrado es el vocabulario de propiedades
 *  de `CellStyle`. */
export type StyleId = string
/** Clave del contexto de presentación del origen (docs/plantillas-cotizacion.md §4). */
export type VariableId = string

/** Lo que una plantilla puede nombrar. Nada más — sin objetos, sin arrays. */
export type CardContextValue = number | string | boolean

/**
 * Bolsa plana de variables de presentación de un origen. Deliberadamente NO
 * es el tipo `XCardContext` estricto (`cotizaciones/lib/card-context/*`):
 * algunas variables pueden estar AUSENTES (§4.3 — una cotización China
 * anterior a `deconsolidation`/`land_transport` no las tiene en su snapshot),
 * y "ausente" tiene que poder distinguirse de "vale 0". Este es el tipo que
 * recibe el renderer; `XCardContext` (con sus claves obligatorias) es el que
 * usa el catálogo (`card-variables/*`) para la exhaustividad en compilación.
 */
export type CardContext = Partial<Record<VariableId, CardContextValue>>

/**
 * Raíz del jsonb. `schema` versiona la FORMA del documento (este tipo), no la
 * plantilla: `quote_card_template_versions.version` versiona la plantilla.
 */
export interface QuoteCardDefinition {
  schema: 1
  /** Redundante con la columna `import_source`, y a propósito: el validador
   *  compara los dos y rechaza una definición pegada en el origen equivocado. */
  source: ImportSource

  /** Ancho total en px. Fijo en 960 en v1 — docs/plantillas-cotizacion.md §8. */
  width: 960
  /** Familia tipográfica. Un único valor permitido en v1. */
  fontFamily: 'Arial, Helvetica, sans-serif'
  /** Color de las líneas de la planilla (`border: 1px solid …`). */
  grid: ColorToken

  /** Nombre → hex. Lo ÚNICO que contiene colores literales. */
  palette: Record<ColorToken, `#${string}`>

  /** El `<colgroup>`. `width` suma exactamente `definition.width`. */
  columns: QuoteCardColumn[]

  /** Estilos con nombre. Una celda sólo puede pisar color; nunca geometría. */
  styles: Record<StyleId, CellStyle>

  /** Textos derivados por tabla de consulta — gramática `{{lookupName}}`
   *  (docs/plantillas-cotizacion.md §3.4). */
  lookups: Record<string, Lookup>

  /** Filas fijas de arriba: fecha/categoría/asesor, título + cabeceras. */
  header: FixedRow[]
  /** Grupos de pago. */
  groups: Group[]
  /** Bloque de totales (filas + celdas laterales con `rowSpan`). */
  totals: Block
  /** Filas fijas de abajo: nota referencial, garantía USA. */
  footer: FixedRow[]
}

export interface QuoteCardColumn {
  id: ColumnId
  /** px. La suma de todas es `definition.width`, exacta, entera. */
  width: number
  /** Etiqueta para el editor. No se renderiza. */
  label: string
}

// ── Estilos ──────────────────────────────────────────────────────────────
/**
 * Vocabulario CERRADO de estilo. No hay `css` libre, no hay `className`, no
 * hay `style` arbitrario: lo que no está acá, no se puede pedir (§8, html-to-image).
 */
export interface CellStyle {
  bg: ColorToken
  fg: ColorToken
  /** 10–28. Fuera de rango el validador rechaza. */
  fontSize: number
  fontWeight: 400 | 700 | 800 | 900
  align: 'left' | 'center' | 'right'
  /** [vertical, horizontal] en px. */
  padding: [number, number]
  lineHeight?: number
  /** `white-space: normal` en vez de `nowrap`. Tri-estado real (con
   *  `exactOptionalPropertyTypes`): AUSENTE = no tocar white-space (el
   *  contenido no lo necesita); `false` = forzar `nowrap`; `true` = forzar
   *  `normal`. Es la única forma de que el renderer reproduzca bit a bit las
   *  tres tarjetas legadas, que fijan `nowrap` en algunos roles (fecha,
   *  asesor, el monto de cada ítem) y no lo tocan en el resto. */
  wrap?: boolean
  /** `font-variant-numeric: tabular-nums`. */
  tabularNums?: boolean
  letterSpacing?: string
  /** Grosor del borde en px (0–6; 0 = sin borde). AUSENTE = 1 px, el de toda
   *  la grilla: las plantillas que no lo piden no cambian. */
  borderWidth?: number
}

/** Lo único que una celda suelta puede pisar del rol. */
export interface StyleOverride {
  bg?: ColorToken
  fg?: ColorToken
}

// ── Contenido de una celda ───────────────────────────────────────────────
/**
 * `text` admite interpolación `{{token}}` y `{{token|formato}}`. `token` es
 * primero buscado en `definition.lookups` (gramática `{{lookupName}}` —
 * docs/plantillas-cotizacion.md §3.4) y si no coincide con ningún lookup se
 * resuelve como variable del contexto. El juego de formatos de la
 * interpolación en texto es CERRADO y chico (`int`, `pct0`, `rate`, `usd`) —
 * distinto del `ValueFormat` de una celda `{kind:'value'}`, que tiene sus
 * propios 5 formatos. Una variable ausente interpola cadena vacía; una
 * variable o lookup desconocido es un error de validación (§9).
 */
export type Content =
  | { kind: 'text'; text: string }
  | { kind: 'value'; variable: VariableId; format: ValueFormat }
  | { kind: 'logo' }
  | { kind: 'blank' }

/**
 * Los cinco formatos que hoy existen en las tres tarjetas, nada más.
 * En modo Live (`hide_currency`) los tres monetarios pierden el símbolo y
 * conservan el número — igual que hoy.
 */
export type ValueFormat =
  | 'usd-suffix' // "12,345 $"  → fmtItem
  | 'usd-prefix' // "$12,345"   → fmtUsd
  | 'bob-prefix' // "Bs86,000"  → fmtBob
  | 'rate' //       "9.60"      → fmtRate (2 decimales)
  | 'integer' //    "12,345"

/** Los cuatro formatos cerrados de la interpolación `{{variable|formato}}`
 *  dentro de un `Content` de tipo `text` (docs/plantillas-cotizacion.md §3.4). */
export type TextInterpolationFormat = 'int' | 'pct0' | 'rate' | 'usd'

// ── Celdas y spans ───────────────────────────────────────────────────────
/**
 * EL PUNTO MÁS IMPORTANTE DEL ESQUEMA: **`colSpan` no se escribe nunca**.
 * Una celda declara qué columnas ocupa por ID; el renderer calcula el entero.
 */
export interface Cell {
  /** ['exchange','rate'] = de esa columna a esa, inclusive. 'all' = todas. */
  span: [ColumnId, ColumnId] | 'all'
  /** 'block' = todas las filas visibles del grupo/bloque al que pertenece. */
  rowSpan?: 'block'
  content: Content
  style: StyleId
  override?: StyleOverride
}

/** Fila cuyas celdas se declaran una por una (cabecera, pie). */
export interface FixedRow {
  id: string
  cells: Cell[]
  hideWhen?: HideRule[]
}

// ── Grupos de pago ───────────────────────────────────────────────────────
export interface Group {
  id: string
  /** Color de banda del grupo. Lo heredan las celdas del grupo que no pisen
   *  con su propio `override` — pisa el `bg` del rol para TODAS las columnas
   *  del ítem por igual (así China pinta label+valor+descripción del mismo
   *  color de banda, aunque sus roles por defecto no compartan `bg`). */
  band?: ColorToken
  rows: ItemRow[]
  /**
   * Celdas de la derecha (tipo de cambio, TC numérico, plazo). Se emiten en la
   * PRIMERA fila visible del grupo con `rowSpan: 'block'`.
   */
  aside: Cell[]
  /** Default `true`: un grupo sin filas visibles no se emite. */
  hideWhenEmpty: boolean
}

/**
 * Celda de una fila de ítem. A diferencia de `Cell`, NO lleva `style` propio
 * (decisión de la etapa 2, ver `supabase/migrations/20260917190000_…sql`):
 * la tipografía/color de base los fija el ROL de la columna
 * (`item${Columna}` — `itemLabel`/`itemValue`/`itemDescription` en las tres
 * semillas v1), `Group.band` pisa el `bg` de ese rol para todo el grupo, y
 * `override` pisa por encima de los dos. Que sea así (rol fijo por id de
 * columna, no un campo `style` explícito) es lo que hace que "agregar una
 * columna" sea una operación local del editor (§8.3): una columna nueva
 * define su propio rol (`item<Columna>`) una vez, sin tocar cada fila.
 */
export interface ItemCell {
  content: Content
  override?: StyleOverride
}

/**
 * Fila de ítem: una celda por cada columna que el `aside` del grupo no cubra,
 * direccionadas por id de columna. Que sea un mapa y no una tupla es lo que
 * hace que agregar una columna sea una operación local del editor (§8.3).
 */
export interface ItemRow {
  id: string
  cells: Record<ColumnId, ItemCell>
  /** Default: `[{ kind: 'zero', variable: <la del value de la fila> }]`. */
  hideWhen: HideRule[]
}

// ── Bloque de totales ────────────────────────────────────────────────────
export interface Block {
  rows: FixedRow[]
  /** Nota + logo, con `rowSpan: 'block'` sobre las filas visibles del bloque. */
  aside: Cell[]
}

// ── Condiciones ──────────────────────────────────────────────────────────
/**
 * NO es un lenguaje de expresiones: son cuatro predicados y la lista se
 * evalúa con OR ("ocultar si alguno se cumple").
 */
export type HideRule =
  | { kind: 'zero'; variable: VariableId } //      el valor es 0 (o falta)
  | { kind: 'absent'; variable: VariableId } //    la variable no está en el contexto
  | { kind: 'flagFalse'; variable: VariableId } // bandera booleana en false (o falta)
  | { kind: 'flagTrue'; variable: VariableId } //  bandera booleana en true

// ── Lookups ──────────────────────────────────────────────────────────────
/**
 * Texto que depende de una variable de texto o booleana. Se referencia desde
 * un `Content` de tipo `text` con la gramática `{{lookupName}}` (el nombre de
 * la clave en `definition.lookups`, no el de la variable `by`).
 */
export interface Lookup {
  by: VariableId
  values: Record<string, string>
  default: string
}
