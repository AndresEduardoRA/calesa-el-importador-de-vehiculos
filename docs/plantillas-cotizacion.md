# Plantillas versionadas de la tarjeta de cotización

Diseño del modelo que reemplaza los tres `client-quote-result-image.tsx` por
**una plantilla versionada por origen**, editable desde
`/configuracion/cotizacion`, y congelada por cotización para que una imagen ya
compartida se siga viendo como el día que se envió.

Esto es **diseño, no implementación**. No hay migración, ni componentes, ni
actions: los tipos TypeScript y el SQL que aparecen acá son ilustrativos y
viven sólo dentro de este documento. Lo que sigue decide **qué** hay que
construir, **en qué orden**, y sobre todo **qué no se le puede permitir al
editor**.

El versionado no se inventa: es el de `quote_formula_versions`, espejado
entero (borrador único por origen, publicar promueve la fila in-place, control
optimista con `expected_published_id`, nota obligatoria, append-only). Donde
este documento dice "igual que la fórmula", quiere decir literalmente igual.

---

## 0. El problema

Los tres orígenes tienen su propia tarjeta exportable, y las tres son copias
que divergieron:

| Archivo                                                 | Líneas | Paleta                            | Anchos de columna         |
| ------------------------------------------------------- | ------ | --------------------------------- | ------------------------- |
| `usa/components/quote/client-quote-result-image.tsx`    | 422    | teal · verde · amarillo · naranja | `[270,110,290,95,70,125]` |
| `china/components/quote/client-quote-result-image.tsx`  | 377    | navy · verde · crema · dorado     | `[325,113,309,72,50,91]`  |
| `office/components/quote/client-quote-result-image.tsx` | 364    | verde ×3 · gris · naranja         | `[325,113,309,72,50,91]`  |

Y los tres builders arman los `groups` con literales: `'COMPRA EN CHINA'`,
`'Traslado al puerto (China)'`, `'1er pago'`, `'4 meses'`,
`'Todo con papeles, fuera de Aduana Nacional CBBA'`. Cambiar la palabra
«GRUA» por «Grúa» es hoy un deploy. Agregar una fila a la tarjeta China fue,
literalmente, la migración `20260917150000` más un cambio en cuatro archivos.

Nada de eso está en la base. El objetivo es que esté: filas, columnas,
textos, colores, plazos y notas editables por un admin, con historial, y con
la garantía de que una cotización emitida en junio no cambia de aspecto
porque en septiembre alguien tocó la plantilla.

---

## 1. Estado verificado

Leído contra el código, no contra la memoria:

| Hecho                                                                                                                              | Consecuencia para el diseño                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Las tres tarjetas son una `<table width=960 tableLayout=fixed>` con `<colgroup>` de **6 columnas** cuyos anchos suman 960          | 960 y "6 columnas" no son casualidad: son el contrato con `html-to-image` (§6)     |
| Los estilos son **objetos `CSSProperties` inline con hex literales**; cero clases de Tailwind, cero `var(--…)`                     | La paleta de la plantilla tiene que serializar a hex. Nada de tokens del tema (§6) |
| Fuente: `Arial, Helvetica, sans-serif` en las tres                                                                                 | El editor no ofrece tipografías                                                    |
| El único `<img>` es el logo, y llega como **data URL** (`useLogoDataUrl`)                                                          | El editor no puede insertar imágenes arbitrarias en v1                             |
| Fila 1 (fecha/categoría/asesor) difiere: China y Oficina fusionan el asesor en una celda de 3 columnas; USA lo parte en `1 + 2`    | La cabecera es **datos**, no un componente por origen                              |
| Fila 2 (título + «Tipo $ Cambio» + «Plazos Pagos») es **estructuralmente idéntica** en los tres                                    | Se unifica sin negociar                                                            |
| China y USA fusionan cambio+TC con `colSpan={2}`; **Oficina no**: muestra el TC numérico en su propia celda                        | La fusión es una propiedad de la plantilla, no del origen                          |
| China pinta **bandas por grupo** (verde → crema → dorado); USA pinta **por ítem** (`valueAccent`); Oficina tiene una sola banda    | El color es dato por grupo y por fila, con el de la fila ganando                   |
| Los ítems con valor `0` **desaparecen** (`.filter(it => it.value > 0)`), y un grupo sin ítems visibles no se emite                 | `hideWhen: 'zero'` es el default, no una opción exótica                            |
| La fila de garantía existe **sólo en USA**; el tercer boliviano (oficial) **sólo en Oficina**                                      | Filas opcionales con condición, no ramas de código                                 |
| `buildAccordionExportData` (cotización guardada) y los tres wizards (valores vivos) producen **el mismo `QuoteExportData`**        | El contexto de variables tiene que poder salir de los dos lados (§2)               |
| `quotes.formula_version_id` ya congela la fórmula, con FK compuesta `(id, import_source)`                                          | La plantilla se cuelga igual, y **es independiente de la fórmula** (§4)            |
| `trg_quotes_enforce_final` (BEFORE UPDATE) **aborta** cualquier UPDATE sobre una cotización `final` si `get_my_role()` no es admin | Un backfill de `quotes` desde una migración **revienta** (§4.3)                    |
| `trg_quote_revisions` escribe una fila de historial por cada UPDATE con diff no vacío                                              | Un backfill ensucia el historial de todas las cotizaciones (§4.3)                  |

---

## 2. Las dos decisiones de fondo

Todo lo demás se deduce de estas dos.

### 2.1 Plantilla ⟂ fórmula: son dos versionados independientes

La fórmula versiona **parámetros de cálculo** (`quote_flete: 900`). La
plantilla versiona **presentación** (qué fila, con qué texto, de qué color,
leyendo qué resultado). No se referencian entre sí: la plantilla **nunca**
nombra una clave de `quote_formula_versions.params`; nombra variables del
resultado ya calculado (`deconsolidation`, `total_bob`, `policy_usd`).

Consecuencia directa y deseada: **publicar una fórmula nueva no invalida
ninguna plantilla**, y publicar una plantilla nueva no mueve un solo total.
Una cotización queda apuntando a dos versiones, una de cada serie:

```
quotes.formula_version_id       → quote_formula_versions       (cuánto cuesta)
quotes.card_template_version_id → quote_card_template_versions (cómo se ve)
```

Esto es lo que hace que el modelo sea seguro de construir: el peor bug posible
de una plantilla es una tarjeta fea, nunca un precio equivocado.

### 2.2 La plantilla manda la estructura; el builder manda qué número es el correcto

El reparto, línea por línea:

- **La plantilla decide**: cuántas columnas y de qué ancho, cuántos grupos,
  cuántas filas por grupo, el texto de cada etiqueta y descripción, el plazo,
  el rótulo del tipo de cambio, los colores, qué variable lee cada celda, qué
  filas son opcionales y con qué condición.
- **El builder (código) decide**: cuál es el número correcto. Que en modo
  `official` el total en dólares sea `totalUsdOfficial ?? totalUsd`, que el
  boliviano de Oficina salga de `officeDisplayRate`, que el asesor se formatee
  con `formatAdvisorName(…, 'first-two-initials')`. Esas son **reglas de
  negocio**, no presentación, y siguen en TypeScript.

El contrato entre los dos es el **contexto de presentación**: una bolsa plana
de variables por origen (§2 del enunciado, §4 de este documento). La plantilla
sólo puede nombrar variables de ese contexto; no puede hacer aritmética, ni
comparaciones, ni condicionales arbitrarios. **No hay motor de expresiones**,
por el mismo motivo por el que la fórmula tampoco lo tiene (entrada del
2026-08-27 en `DECISIONES.md`): un grafo de expresiones editable desde una
pantalla de configuración es una superficie donde un admin puede romper
silenciosamente un documento que se le manda a un cliente.

---

## 3. El esquema del jsonb `definition`

Vive en `share/quote-card-definition.ts`, al lado de `quote-export.ts` y por el
mismo motivo: es el **contrato de presentación**, y su dueño es la capa de
exportar/compartir. `cotizaciones` lo implementa y lo consume; la dirección
`cotizaciones → share` no se invierte.

### 3.1 Tipos

```ts
// ── Identificadores ────────────────────────────────────────────────────────
/** Id de columna dentro de la plantilla, ej. 'label' | 'value' | 'extra_1'. */
type ColumnId = string
/** Token de `palette`. Único lugar donde un color puede escribirse como hex. */
type ColorToken = string
/** Clave del contexto de presentación del origen (§4). */
type VariableId = string

/**
 * Raíz del jsonb. `schema` versiona la FORMA del documento (este tipo), no la
 * plantilla: `quote_card_template_versions.version` versiona la plantilla.
 * Son dos ejes distintos y confundirlos es el clásico de los jsonb
 * versionados — una v12 de la plantilla China puede seguir siendo `schema: 1`.
 */
export interface QuoteCardDefinition {
  schema: 1
  /** Redundante con la columna `import_source`, y a propósito: el validador
   *  compara los dos y rechaza una definición pegada en el origen equivocado. */
  source: ImportSource

  /** Ancho total en px. Fijo en 960 en v1 — ver §8. */
  width: 960
  /** Familia tipográfica. Un único valor permitido en v1 — ver §8. */
  fontFamily: 'Arial, Helvetica, sans-serif'
  /** Color de las líneas de la planilla (`border: 1px solid …`). */
  grid: ColorToken

  /** Nombre → hex. Lo ÚNICO que contiene colores literales. */
  palette: Record<ColorToken, `#${string}`>

  /** El `<colgroup>`. `width` suma exactamente `definition.width`. */
  columns: Column[]

  /** Estilos con nombre. Una celda sólo puede pisar color; nunca geometría. */
  styles: Record<StyleId, CellStyle>

  /** Textos derivados por tabla de consulta (§3.4). */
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

interface Column {
  id: ColumnId
  /** px. La suma de todas es `definition.width`, exacta, entera. */
  width: number
  /** Etiqueta para el editor. No se renderiza. */
  label: string
}

// ── Estilos ────────────────────────────────────────────────────────────────
/**
 * Nombre de un estilo definido POR la plantilla en `definition.styles`. NO es
 * un enum cerrado: lo cerrado es el vocabulario de propiedades de `CellStyle`,
 * que es donde está el riesgo. Las semillas v1 usan nombres como `headerDate`,
 * `title`, `itemValue`, `totalNote` — convención, no contrato.
 */
type StyleId = string

/**
 * Vocabulario CERRADO de estilo. No hay `css` libre, no hay `className`, no
 * hay `style` arbitrario: lo que no está acá, no se puede pedir. El motivo es
 * `html-to-image` (§8) y el hecho de que una tarjeta rota se le manda a un
 * cliente por WhatsApp sin que nadie la revise.
 */
interface CellStyle {
  bg: ColorToken
  fg: ColorToken
  /** 10–28. Fuera de rango el validador rechaza. */
  fontSize: number
  fontWeight: 400 | 700 | 800 | 900
  align: 'left' | 'center' | 'right'
  /** [vertical, horizontal] en px. */
  padding: [number, number]
  lineHeight?: number
  /** `white-space: normal` en vez de `nowrap`. */
  wrap?: boolean
  /** `font-variant-numeric: tabular-nums`. */
  tabularNums?: boolean
  letterSpacing?: string
}

/** Lo único que una celda suelta puede pisar del rol. */
interface StyleOverride {
  bg?: ColorToken
  fg?: ColorToken
}

// ── Contenido de una celda ─────────────────────────────────────────────────
/**
 * `text` admite interpolación `{{token}}` y `{{token|formato}}` con un juego
 * cerrado de formatos (`int`, `pct0`, `rate`, `usd`). La gramática de
 * `token` es `{{lookupName}}`, no `{{variable}}`: primero se busca en
 * `definition.lookups` por su nombre (la clave del mapa, ej. `precioLabel`
 * en el ejemplo de USA — §3.4), y sólo si no coincide con ningún lookup se
 * resuelve como variable del contexto (`{{date}}`, `{{asesor}}`). Los dos
 * espacios de nombres son disjuntos por convención del editor. Una variable
 * ausente interpola cadena vacía; una variable o lookup desconocido es un
 * error de validación (§9).
 */
type Content =
  | { kind: 'text'; text: string }
  | { kind: 'value'; variable: VariableId; format: ValueFormat }
  | { kind: 'logo' }
  | { kind: 'blank' }

/**
 * Los cinco formatos que hoy existen en las tres tarjetas, nada más.
 * En modo Live (`hideCurrency`) los tres monetarios pierden el símbolo y
 * conservan el número — igual que hoy.
 */
type ValueFormat =
  | 'usd-suffix' // "12,345 $"  → fmtItem
  | 'usd-prefix' // "$12,345"   → fmtUsd
  | 'bob-prefix' // "Bs86,000"  → fmtBob
  | 'rate' //       "9.60"      → fmtRate (2 decimales)
  | 'integer' //    "12,345"

// ── Celdas y spans ─────────────────────────────────────────────────────────
/**
 * EL PUNTO MÁS IMPORTANTE DEL ESQUEMA: **`colSpan` no se escribe nunca**.
 * Una celda declara qué columnas ocupa por ID; el renderer calcula el entero.
 * Así, insertar una columna adentro de un rango la absorbe sola y el
 * `colgroup` y los `colSpan` no pueden desincronizarse (§8.3).
 */
interface Cell {
  /** ['exchange','rate'] = de esa columna a esa, inclusive. 'all' = todas. */
  span: [ColumnId, ColumnId] | 'all'
  /** 'block' = todas las filas visibles del grupo/bloque al que pertenece. */
  rowSpan?: 'block'
  content: Content
  style: StyleId
  override?: StyleOverride
}

/** Fila cuyas celdas se declaran una por una (cabecera, pie). */
interface FixedRow {
  id: string
  cells: Cell[]
  hideWhen?: HideRule[]
}

// ── Grupos de pago ─────────────────────────────────────────────────────────
interface Group {
  id: string
  /** Color de banda del grupo. Lo heredan las celdas del grupo que no pisen. */
  band?: ColorToken
  rows: ItemRow[]
  /**
   * Celdas de la derecha (tipo de cambio, TC numérico, plazo). Se emiten en la
   * PRIMERA fila visible del grupo con `rowSpan: 'block'`. Entre `aside` y las
   * celdas de `ItemRow.cells` tienen que cubrir todas las columnas, exactamente
   * una vez (§9.1).
   */
  aside: Cell[]
  /** Default `true`: un grupo sin filas visibles no se emite. Como hoy. */
  hideWhenEmpty: boolean
}

/**
 * Fila de ítem: una celda por cada columna que el `aside` del grupo no cubra,
 * direccionadas por id de columna. Que sea un mapa y no una tupla es lo que
 * hace que agregar una columna sea una operación local del editor (§8.3).
 *
 * A propósito, la celda de un `ItemRow` NO lleva `style` propio (a diferencia
 * de `Cell`, que sí lo exige) — decisión de la etapa 2, fijada en el header de
 * `supabase/migrations/20260917190000_quote_card_template_versions.sql`. La
 * tipografía/color de base los fija el ROL de la columna: la semilla declara
 * un estilo `item<Columna>` por columna cubierta por `ItemRow.cells`
 * (`itemLabel`/`itemValue`/`itemDescription` en las tres v1, para
 * `label`/`value`/`description`); `Group.band`, si está, pisa el `bg` de ese
 * rol para TODAS las columnas del ítem, de forma uniforme, durante todo el
 * grupo; y el `override` de una celda suelta pisa por encima de los dos.
 * China/Oficina pintan sus grupos con `band`; USA no fija `band` en ningún
 * grupo — su acento es "por ítem" (§5.2) — y pisa fila por fila con
 * `override` en los grupos 2 y 3. Si el editor (etapa 6) agrega una columna
 * nueva, la operación es declarar su estilo `item<Columna>` una vez, no tocar
 * cada fila.
 */
interface ItemRow {
  id: string
  cells: Record<ColumnId, { content: Content; override?: StyleOverride }>
  /** Default: `[{ kind: 'zero', variable: <la del value de la fila> }]`. */
  hideWhen: HideRule[]
}

// ── Bloque de totales ──────────────────────────────────────────────────────
interface Block {
  rows: FixedRow[]
  /** Nota + logo, con `rowSpan: 'block'` sobre las filas visibles del bloque. */
  aside: Cell[]
}

// ── Condiciones ────────────────────────────────────────────────────────────
/**
 * NO es un lenguaje de expresiones: son cuatro predicados y la lista se
 * evalúa con OR ("ocultar si alguno se cumple"). Cubre las seis condiciones
 * que hoy existen repartidas en las tres tarjetas. Si mañana hace falta una
 * quinta, se agrega acá y al validador — no se abre la puerta a `eval`.
 */
type HideRule =
  | { kind: 'zero'; variable: VariableId } //      el valor es 0 (o falta)
  | { kind: 'absent'; variable: VariableId } //    la variable no está en el contexto
  | { kind: 'flagFalse'; variable: VariableId } // bandera booleana en false
  | { kind: 'flagTrue'; variable: VariableId }

// ── Lookups ────────────────────────────────────────────────────────────────
/**
 * Texto que depende de una variable de texto o booleana. Existe porque sin él
 * la plantilla de USA sería medio editable: las cuatro categorías por
 * `vehicle_type`, los dos `totalNote`, las dos descripciones de transporte y
 * el par «Remate (costo aprox.)» / «Precio» por `kind` seguirían siendo
 * literales en TypeScript.
 */
interface Lookup {
  by: VariableId
  values: Record<string, string>
  default: string
}
```

### 3.2 Lo que el esquema deliberadamente NO tiene

- **`colSpan`/`rowSpan` numéricos.** Derivados, siempre (§8.3).
- **CSS libre.** `CellStyle` es un vocabulario cerrado; `StyleOverride` sólo
  color.
- **Expresiones.** Ni aritmética, ni comparaciones, ni condicionales anidados.
  `HideRule` son cuatro predicados y `Lookup` es una tabla.
- **Imágenes propias.** `{ kind: 'logo' }` y nada más (§8.2).
- **Un `flags jsonb` "reservado"** como el de `quote_formula_versions`. Allá
  tiene sentido porque `params` es plano; acá `definition` ya es un documento,
  y una segunda bolsa reservada al lado sería cargo cult.

### 3.3 Ejemplo completo: la v1 de China

Reproduce exactamente lo que hoy dibuja
`china/components/quote/client-quote-result-image.tsx` con los datos de
`buildChinaExportData`. Los `styles` se listan una vez y las 10 filas de
ítems los referencian.

<!-- prettier-ignore -->
```jsonc
{
  "schema": 1,
  "source": "china",
  "width": 960,
  "fontFamily": "Arial, Helvetica, sans-serif",
  "grid": "grid",

  "palette": {
    "navy": "#17365D",
    "red": "#C00000",
    "yellow": "#FFFF00",
    "green": "#92D050",
    "cream": "#FCE4D6",
    "gold": "#E7B717",
    "maroon": "#953734",
    "grid": "#1a1a1a",
    "ink": "#1a1a1a",
    "ink-soft": "#111111",
    "white": "#ffffff"
  },

  "columns": [
    {"id": "label", "width": 325, "label": "Concepto"},
    {"id": "value", "width": 113, "label": "Monto"},
    {"id": "description", "width": 309, "label": "Descripción"},
    {"id": "exchange", "width": 72, "label": "Tipo de cambio"},
    {"id": "rate", "width": 50, "label": "TC"},
    {"id": "term", "width": 91, "label": "Plazo"}
  ],

  "styles": {
    "headerDate": {"bg": "white", "fg": "ink-soft", "fontSize": 15, "fontWeight": 700, "align": "center", "padding": [5, 10]},
    "headerCategory": {"bg": "white", "fg": "ink-soft", "fontSize": 13, "fontWeight": 700, "align": "center", "padding": [5, 10], "lineHeight": 1.2, "wrap": true},
    "headerAdvisor": {"bg": "white", "fg": "ink-soft", "fontSize": 15, "fontWeight": 700, "align": "left", "padding": [5, 10]},
    "title": {"bg": "navy", "fg": "white", "fontSize": 24, "fontWeight": 900, "align": "center", "padding": [8, 14], "letterSpacing": "0.01em"},
    "tipoCambio": {"bg": "red", "fg": "white", "fontSize": 14, "fontWeight": 800, "align": "center", "padding": [5, 10]},
    "plazos": {"bg": "yellow", "fg": "ink-soft", "fontSize": 13, "fontWeight": 800, "align": "center", "padding": [5, 10], "lineHeight": 1.15},
    "itemLabel": {"bg": "green", "fg": "ink", "fontSize": 17, "fontWeight": 400, "align": "left", "padding": [5, 10]},
    "itemValue": {"bg": "green", "fg": "ink", "fontSize": 17, "fontWeight": 700, "align": "right", "padding": [5, 10], "tabularNums": true},
    "itemDescription": {"bg": "green", "fg": "ink", "fontSize": 12.5, "fontWeight": 700, "align": "left", "padding": [5, 10], "lineHeight": 1.2, "wrap": true},
    "exchange": {"bg": "green", "fg": "ink", "fontSize": 14, "fontWeight": 800, "align": "center", "padding": [5, 10]},
    "term": {"bg": "green", "fg": "ink", "fontSize": 13, "fontWeight": 800, "align": "center", "padding": [5, 10], "lineHeight": 1.15},
    "totalLabel": {"bg": "navy", "fg": "white", "fontSize": 18, "fontWeight": 900, "align": "left", "padding": [12, 10]},
    "totalValue": {"bg": "navy", "fg": "yellow", "fontSize": 18, "fontWeight": 900, "align": "center", "padding": [5, 10], "tabularNums": true},
    "totalNote": {"bg": "navy", "fg": "white", "fontSize": 14, "fontWeight": 800, "align": "center", "padding": [5, 10], "lineHeight": 1.25, "wrap": true},
    "bobLabel": {"bg": "maroon", "fg": "white", "fontSize": 16, "fontWeight": 900, "align": "left", "padding": [5, 10]},
    "bobValue": {"bg": "maroon", "fg": "white", "fontSize": 16, "fontWeight": 900, "align": "center", "padding": [5, 10], "tabularNums": true},
    "logo": {"bg": "white", "fg": "ink", "fontSize": 14, "fontWeight": 400, "align": "center", "padding": [5, 10]},
    "note": {"bg": "red", "fg": "white", "fontSize": 13, "fontWeight": 700, "align": "center", "padding": [5, 10], "lineHeight": 1.3, "wrap": true},
    "blank": {"bg": "white", "fg": "ink", "fontSize": 14, "fontWeight": 400, "align": "left", "padding": [5, 10]}
  },

  "lookups": {},

  "header": [
    {
      "id": "meta",
      "cells": [
        {"span": ["label", "label"], "style": "headerDate", "content": {"kind": "text", "text": "{{date}}"}},
        {"span": ["value", "description"], "style": "headerCategory", "content": {"kind": "text", "text": "COTIZACIÓN ELECTRICOS CHINA"}},
        {"span": ["exchange", "term"], "style": "headerAdvisor", "content": {"kind": "text", "text": "Asesor: {{asesor}}"}}
      ]
    },
    {
      "id": "titulo",
      "cells": [
        {"span": ["label", "description"], "style": "title", "content": {"kind": "text", "text": "{{title}}"}},
        {"span": ["exchange", "rate"], "style": "tipoCambio", "content": {"kind": "text", "text": "Tipo $ Cambio"}},
        {"span": ["term", "term"], "style": "plazos", "content": {"kind": "text", "text": "Plazos Pagos"}}
      ]
    }
  ],

  "groups": [
    {
      "id": "primer-pago",
      "band": "green",
      "hideWhenEmpty": true,
      "aside": [
        {"span": ["exchange", "rate"], "rowSpan": "block", "style": "exchange", "content": {"kind": "text", "text": "Paralelo"}},
        {"span": ["term", "term"], "rowSpan": "block", "style": "term", "content": {"kind": "text", "text": "1er pago"}}
      ],
      "rows": [
        {
          "id": "compra",
          "hideWhen": [{"kind": "zero", "variable": "purchase_china"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "COMPRA EN CHINA"}},
            "value": {"content": {"kind": "value", "variable": "purchase_china", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Precio de compra en China"}}
          }
        },
        {
          "id": "docs-export",
          "hideWhen": [{"kind": "zero", "variable": "export_docs"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "DOCUMENTOS DE EXPORTACIÓN"}},
            "value": {"content": {"kind": "value", "variable": "export_docs", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Documentos de exportacion China"}}
          }
        },
        {
          "id": "transferencia",
          "hideWhen": [{"kind": "zero", "variable": "transfer"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "TRANSFERENCIA A CHINA"}},
            "value": {"content": {"kind": "value", "variable": "transfer", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Comisión + 4% (transferencia a China)"}}
          }
        }
      ]
    },
    {
      "id": "segundo-pago",
      "band": "cream",
      "hideWhenEmpty": true,
      "aside": [
        {"span": ["exchange", "rate"], "rowSpan": "block", "style": "exchange", "override": {"bg": "cream"}, "content": {"kind": "text", "text": "Paralelo"}},
        {"span": ["term", "term"], "rowSpan": "block", "style": "term", "override": {"bg": "cream"}, "content": {"kind": "text", "text": "2do pago"}}
      ],
      "rows": [
        {
          "id": "grua",
          "hideWhen": [{"kind": "zero", "variable": "crane"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "GRUA"}},
            "value": {"content": {"kind": "value", "variable": "crane", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Traslado al puerto (China)"}}
          }
        },
        {
          "id": "maritimo",
          "hideWhen": [{"kind": "zero", "variable": "transport"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "TRANSPORTE MARITIMO"}},
            "value": {"content": {"kind": "value", "variable": "transport", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "CHINA / CHILE - IQUIQUE"}}
          }
        },
        {
          "id": "desconsolidacion",
          "hideWhen": [{"kind": "zero", "variable": "deconsolidation"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "DESCONSOLIDACION"}},
            "value": {"content": {"kind": "value", "variable": "deconsolidation", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Cargos de manipuleo / Contenedor"}}
          }
        },
        {
          "id": "terrestre",
          "hideWhen": [{"kind": "zero", "variable": "land_transport"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "TRANSPORTE TERRESTRE"}},
            "value": {"content": {"kind": "value", "variable": "land_transport", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "CHILE - IQUIQUE / BOLIVIA - CBBA"}}
          }
        },
        {
          "id": "comision",
          "hideWhen": [{"kind": "zero", "variable": "logistics_commission"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "COMISION"}},
            "value": {"content": {"kind": "value", "variable": "logistics_commission", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Servicio de logistica"}}
          }
        },
        {
          "id": "docs-ingreso",
          "hideWhen": [{"kind": "zero", "variable": "entry_docs"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "DOCUMENTOS DE INGRESO"}},
            "value": {"content": {"kind": "value", "variable": "entry_docs", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Facturas y documento de ingreso"}}
          }
        }
      ]
    },
    {
      "id": "poliza",
      "band": "gold",
      "hideWhenEmpty": true,
      "aside": [
        {"span": ["exchange", "rate"], "rowSpan": "block", "style": "exchange", "override": {"bg": "gold"}, "content": {"kind": "text", "text": "Oficial/Flex"}},
        {"span": ["term", "term"], "rowSpan": "block", "style": "term", "override": {"bg": "gold"}, "content": {"kind": "text", "text": "4 meses"}}
      ],
      "rows": [
        {
          "id": "poliza",
          "hideWhen": [{"kind": "zero", "variable": "policy_usd"}],
          "cells": {
            "label": {"content": {"kind": "text", "text": "PÓLIZA"}},
            "value": {"content": {"kind": "value", "variable": "policy_usd", "format": "usd-suffix"}},
            "description": {"content": {"kind": "text", "text": "Costo de la Póliza y gastos aduaneros"}}
          }
        }
      ]
    }
  ],

  "totals": {
    "aside": [
      {
        "span": ["description", "exchange"],
        "rowSpan": "block",
        "style": "totalNote",
        "content": {"kind": "text", "text": "Todo con papeles, fuera de Aduana Nacional CBBA"}
      },
      {"span": ["rate", "term"], "rowSpan": "block", "style": "logo", "content": {"kind": "logo"}}
    ],
    "rows": [
      {
        "id": "usd",
        "cells": [
          {"span": ["label", "label"], "style": "totalLabel", "content": {"kind": "text", "text": "TOTAL APROX. DÓLARES AMERICANOS:"}},
          {"span": ["value", "value"], "style": "totalValue", "content": {"kind": "value", "variable": "total_usd_display", "format": "usd-prefix"}}
        ]
      },
      {
        "id": "bob",
        "hideWhen": [{"kind": "flagFalse", "variable": "show_bob"}],
        "cells": [
          {"span": ["label", "label"], "style": "bobLabel", "content": {"kind": "text", "text": "TOTAL BOLIVIANOS:"}},
          {"span": ["value", "value"], "style": "bobValue", "content": {"kind": "value", "variable": "total_bob", "format": "bob-prefix"}}
        ]
      }
    ]
  },

  "footer": [
    {
      "id": "disclaimer",
      "cells": [
        {
          "span": "all",
          "style": "note",
          "content": {
            "kind": "text",
            "text": "Nota: Está es una cotización referencial. Los valores deben ajustarse según el tipo de cambio del día que se realicen los pagos."
          }
        }
      ]
    }
  ]
}
```

Dos cosas que se ven en el ejemplo y que importan:

1. **El color de banda de cada grupo es literal** (`green`, `cream`, `gold`).
   Hoy sale de `bandColor(accent, parallelIndex)`: verde para el primer grupo
   paralelo, crema para el segundo, dorado para el oficial. Con el color
   literal, un caso cambia: **si el primer grupo quedara entero vacío, el
   segundo se pintaría crema en vez de verde**. Es inalcanzable en la práctica
   (`purchase_china` es el precio del vehículo; si el snapshot es `null`,
   ningún grupo se emite y las dos versiones coinciden), y el test de paridad
   lo fija como caso explícito (§7.2). Se acepta a cambio de que «cambiá el
   grupo 2 a azul» tenga una respuesta obvia en el editor, que la regla por
   índice no permite.

2. **`total_usd_display`** no existe hoy como campo: es el
   `showOfficial ? (totalUsdOfficial ?? totalUsd) : totalUsd` de la tarjeta,
   movido al builder. Es exactamente la frontera de §2.2: la plantilla dice
   dónde va el total; el código dice cuál de los dos totales es el correcto
   para este modo de cambio.

### 3.4 Los lookups, con el caso real de USA

La plantilla de USA necesita cinco. Se referencian con la gramática
`{{lookupName}}` de §3.1 — `{{category}}`, `{{precioLabel}}`, etc., no
`{{vehicle_type}}` ni `{{kind}}` (esas son las variables de las que dependen,
vía `by`):

```jsonc
"lookups": {
  "category": {
    "by": "vehicle_type",
    "values": {
      "auto":      "COTIZACIÓN VEHÍCULOS A GASOLINA EEUU - BOLVIA",
      "moto":      "COTIZACIÓN MOTO EEUU - BOLIVIA",
      "hybrid":    "COTIZACIÓN HÍBRIDOS Y ELÉCTRICOS EEUU - BOL",
      "usa_chile": "COTIZACIÓN VEHÍCULOS EEUU - CHILE"
    },
    "default": "COTIZACIÓN"
  },
  "precioLabel":  { "by": "kind", "values": { "final": "Precio", "preliminary": "Remate (costo aprox.)" }, "default": "Remate (costo aprox.)" },
  "precioDesc":   { "by": "kind", "values": { "final": "Costo adquirido en subasta Copart/IAAI", "preliminary": "Probabilidad de compra en subasta" }, "default": "Probabilidad de compra en subasta" },
  "transporteDesc": { "by": "vehicle_type", "values": { "usa_chile": "USA - Chile" }, "default": "USA - Chile / Chile - Bolivia (Cbba.)" },
  "totalNote":    { "by": "vehicle_type", "values": { "usa_chile": "No incluye reparación" }, "default": "Todo con papeles, fuera de Aduana Nacional Cochabamba (No incluye reparación)" }
}
```

Y la fila de transferencia usa el formato inline:
`"Comisión giro {{transfer_percent|pct0}} %"`, que reproduce
`${(p.transfer_percent * 100).toFixed(0)}` sin abrir aritmética.

Las condiciones `showPolicy` / `showDoc` / `showHybrid` de USA **no** se
expresan con una regla nueva: hoy son `vehicleType !== 'usa_chile'`,
`vehicleType ∈ {auto, hybrid}` y `vehicleType === 'hybrid'` — reglas de
negocio sobre qué conceptos aplican a qué tipo de vehículo, o sea del lado del
builder (§2.2). El contexto de USA expone tres banderas
(`show_policy`, `show_documentation`, `show_hybrid_export`) y cada fila lleva
`hideWhen: [{ flagFalse: … }, { zero: … }]`, que con la semántica OR de la
lista reproduce exactamente el `showX && valor > 0` de hoy.

---

## 4. El catálogo de variables por origen

### 4.1 De dónde sale

De un **contexto de presentación** por origen: una bolsa plana que produce el
código y consume la plantilla. Ya existe de hecho, sin nombre: es lo que hoy
reciben los tres builders. Sólo hay que darle forma y dejarlo salir de los dos
lados que ya lo producen.

| Origen  | Hoy el builder recibe                                  | El contexto sale de                                                                                |
| ------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| China   | `snapshot: Record<string, unknown>` (`china_snapshot`) | `ChinaSnapshot` menos `constants_used` — el wizard pasa `computed.snapshot`, el listado la columna |
| USA     | `QuoteBuildParams` (28 campos sueltos)                 | Los mismos 28, agrupados; `buildExportData` ya los arma desde las columnas planas                  |
| Oficina | 8 parámetros sueltos                                   | Los mismos 8, más los derivados de `officeDisplayRate`/`officeDisplayBob`                          |

Los dos caminos que ya existen se conservan tal cual: el wizard lo arma con
los valores vivos, el listado/compartir lo arma desde la fila guardada. Lo
único que cambia es que **el resultado ya no es un `QuoteExportData` con los
grupos armados**, sino el contexto plano: los grupos los pone la plantilla.

```ts
/** Lo que una plantilla puede nombrar. Nada más. */
export type CardContextValue = number | string | boolean

export interface ChinaCardContext {
  // Cabecera
  date: string
  title: string
  asesor: string
  // Snapshot — OPCIONALES a propósito, ver más abajo
  purchase_china?: number
  export_docs?: number
  transfer?: number
  crane?: number
  transport?: number
  deconsolidation?: number
  land_transport?: number
  logistics_commission?: number
  entry_docs?: number
  policy_usd?: number
  tc_paralelo?: number
  tc_oficial?: number
  // Agregados del snapshot — SIEMPRE presentes, ver más abajo
  total_usd: number
  total_bob: number
  // Derivado de presentación — lo decide el CÓDIGO, no la plantilla (§2.2)
  total_usd_display: number
  // Banderas
  show_bob: boolean
  hide_currency: boolean
  exchange_mode: ExchangeMode
}
```

Corrección de la etapa 3 sobre esta sección: la primera redacción de este
documento hacía `ChinaCardContext extends Omit<ChinaSnapshot,
'constants_used'>`, con las diez claves del snapshot obligatorias — como
`ChinaSnapshot` mismo. Eso no se sostiene contra §4.3: para distinguir
"ausente" de "vale 0" (la cotización China anterior a
`deconsolidation`/`land_transport`), la clave ausente tiene que poder
**faltar del objeto**, algo que un campo `number` requerido no puede
expresar — así que las diez quedan `?:` acá. Las dos que sí quedan
obligatorias, `total_usd`/`total_bob` (más el derivado `total_usd_display`),
son a propósito: la tarjeta legada las muestra siempre, foldeadas a 0 vía
`snapNum` cuando faltan, y si acá también foldearan a 0 en vez de quedar
`?:`, el renderer nunca mostraría una fila «—» que hoy no existe (ver el
fixture `china_snapshot = null` del test de paridad, §7.2). Que China siga
sacando su vocabulario del motor (`ChinaSnapshot`) no es cosmético: es la
misma regla que ya gobierna `CHINA_CONSTANT_KEYS` («la única fuente del
vocabulario»). Agregar un campo al snapshot obliga a catalogarlo; quitarlo
rompe la compilación en el catálogo.

### 4.2 El catálogo, y cómo se mantiene sincronizado

```ts
export interface CardVariableMeta {
  /** Lo que ve el admin en el selector del editor. */
  label: string
  kind: 'money' | 'rate' | 'percent' | 'text' | 'flag'
  /** Una línea en llano: de dónde sale ese número. */
  description: string
}

export const CHINA_CARD_VARIABLES = {
  purchase_china: {
    label: 'Compra en China',
    kind: 'money',
    description: 'Precio pagado al proveedor chino.',
  },
  deconsolidation: {
    label: 'Desconsolidación',
    kind: 'money',
    description: 'Cargos de manipuleo y contenedor en Iquique.',
  },
  // …
  total_usd_display: {
    label: 'Total en dólares (según el modo)',
    kind: 'money',
    description: 'El total que corresponde al modo de cambio elegido.',
  },
} as const satisfies Record<keyof ChinaCardContext, CardVariableMeta>
```

Cuatro candados, de más barato a más caro — el mismo escalonado que ya usa
`quote-formula.ts` con `AllQuoteSettingKeysClassified`:

1. **`satisfies Record<keyof XCardContext, …>`** — agregar una clave al
   contexto sin catalogarla no compila; catalogar una clave que no existe,
   tampoco. Es gratis y corre en cada `pnpm typecheck` del pre-commit.
2. **Test de ida y vuelta** (`card-variables.test.ts`): construye el contexto
   de cada origen desde un fixture real y compara `Object.keys(ctx)` contra el
   catálogo en las dos direcciones. Atrapa lo que el tipo no ve: China lee un
   `jsonb`, y un tipo no impide que una clave venga con otro nombre.
3. **El editor sólo ofrece lo que está en el catálogo.** No hay campo de texto
   libre para el nombre de una variable: es un combobox.
4. **`pnpm verify:card-templates`** (familia de `verify:formulas`): recorre
   **todas** las filas de `quote_card_template_versions` —borrador, publicada y
   archivadas— y reporta cada `variable` que no esté en el catálogo de su
   origen. Reporta, no arregla: una plantilla archivada con una variable muerta
   es información histórica, no un error a corregir.

### 4.3 Qué pasa cuando la plantilla nombra una variable que el snapshot no tiene

El caso real: las cotizaciones China anteriores a
`20260917150000_quote_china_deconsolidation_land_transport.sql` no tienen
`deconsolidation` ni `land_transport` en su `china_snapshot`.

Primero, una corrección de fondo: hoy `snapNum(s, 'deconsolidation')` devuelve
`0` tanto si la clave falta como si vale cero. **El contexto tiene que
distinguirlos**: la clave ausente se omite del objeto, no se rellena con 0. Sin
eso, «falta el dato» y «el dato es cero» son indistinguibles y no hay
diagnóstico posible.

Con esa distinción hecha, la resolución es de tres estados:

| Estado         | `hideWhen: zero` | Celda sin regla de ocultar | Diagnóstico |
| -------------- | ---------------- | -------------------------- | ----------- |
| presente y ≠ 0 | se muestra       | se muestra                 | —           |
| presente y = 0 | **fila oculta**  | `0 $`                      | —           |
| ausente        | **fila oculta**  | `—`                        | `missing`   |

Las dos reglas que importan:

- **Ausente se comporta como cero para ocultar.** Es lo que hace que la
  migración sea invisible: una cotización China de junio, bajo la v1 semilla
  (que sí tiene la fila «DESCONSOLIDACION»), esconde esa fila exactamente como
  hoy, porque su snapshot no trae la clave.
- **Ausente nunca es `NaN` ni una excepción.** Una celda obligada a pintar algo
  pinta `—`. El consumidor de esto es una imagen que ya se le mandó a un
  cliente: degradar es correcto, romper no.

El renderer devuelve además una lista de diagnósticos
(`{ missing: VariableId[], unresolvedStyles: StyleId[], gridErrors: … }`) que
**no se le muestra nunca al cliente**. Se muestra en dos lados: en la vista
previa del editor (con la cotización de referencia elegida) y en
`verify:card-templates`.

Y una conclusión tranquilizadora que conviene tener escrita: en régimen normal
este camino casi no se usa. Una cotización apunta a **su** versión de
plantilla, y esa versión fue escrita cuando esas variables existían. El estado
`ausente` aparece sobre todo (a) en cotizaciones anteriores a las variables
nuevas, que es el caso de arriba y se resuelve ocultando la fila, y (b) en la
vista previa del editor cuando el admin elige como referencia una cotización
vieja — donde ver `—` y el aviso es exactamente lo que se quiere.

---

## 5. Un solo renderer manejado por la definición

### 5.1 Qué se unifica de verdad

Todo el cuerpo de los tres archivos actuales. Un único componente
`QuoteCard({ definition, context })` en
`cotizaciones/components/quote-card/`, que:

- arma el `<table width={definition.width} tableLayout="fixed">` y el
  `<colgroup>` desde `definition.columns`;
- resuelve cada `CellStyle` a un `CSSProperties` (la función que hoy está
  triplicada como `base`/`headerCell`/`titleCell`/…);
- resuelve `span` → `colSpan` y `'block'` → `rowSpan` contando filas visibles;
- aplica `hideWhen` a filas y grupos, y descarta el grupo entero si no le queda
  ninguna fila;
- formatea los valores con los cinco `ValueFormat`, aplicando `hide_currency`
  del contexto (modo Live) en un solo lugar en vez de tres pares
  `fmtItem/fmtUsd/fmtBob` idénticos;
- interpola `{{variable}}` y `{{#lookup}}`;
- pinta el `<img>` del logo con el mismo `eslint-disable` y el mismo
  `height: 54` de hoy.

`resolveExportTemplate` sigue existiendo y sigue siendo el punto único de
decisión, pero deja de elegir entre tres componentes: elige la **definición**.
Su hermano `buildAccordionExportData` deja de armar grupos y pasa a armar el
**contexto**. Los dos siguen teniendo que estar de acuerdo, y sigue valiendo la
advertencia del README de `cotizaciones`: son dos puntos de decisión, no uno.

### 5.2 Qué diferencia entre orígenes es irreductible (y por eso es dato)

Todas estas son datos de la plantilla, no ramas del renderer:

| Diferencia                                                                  | Cómo queda                                                 |
| --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Anchos de columna (`[270,110,290,95,70,125]` vs `[325,113,309,72,50,91]`)   | `columns[].width`                                          |
| Paletas enteras                                                             | `palette` + `styles`                                       |
| Asesor en una celda (China/Oficina) vs partido en dos (USA)                 | dos celdas distintas en la fila `meta` del `header`        |
| Cambio+TC fusionados (China/USA) vs separados con TC numérico (Oficina)     | el `span` del `aside`: `['exchange','rate']` vs dos celdas |
| Banda por grupo (China) vs acento por ítem (USA) vs banda única (Oficina)   | `group.band` + `ItemRow.cells[…].override`                 |
| Nota del total sobre 2 columnas (China/Oficina) vs 1 (USA)                  | el `span` del `aside` de `totals`                          |
| Fila de garantía                                                            | una `FixedRow` en `footer` de USA; no existe en los otros  |
| Tercer boliviano al TC oficial                                              | una `FixedRow` más en `totals` de Oficina                  |
| Categorías por tipo de vehículo, nota del total por ruta, «Precio»/«Remate» | `lookups`                                                  |

**Lo que NO se puede volver dato, y por eso se queda en código**: cuál número
es el correcto. `officeDisplayRate`/`officeDisplayBob`, el
`totalUsdOfficial ?? totalUsd` del modo oficial, la suma
`policy + ga + ice + iva` que se muestra como «Nacionalización»,
`formatAdvisorName(…, 'first-two-initials')`, el `Math.round(auction * 0.15)`
de la garantía cuando no viene precalculada. Todo eso son reglas de negocio y
viven en el builder del contexto (§2.2). La plantilla decide **dónde** va
«Nacionalización» y de qué color; no decide qué la compone.

### 5.3 Dónde vive cada pieza

```
share/quote-card-definition.ts                  # el tipo (contrato de presentación)
cotizaciones/components/quote-card-template/    # el renderer + resolución de estilos/spans
cotizaciones/lib/card-context/{usa,china,office}.ts   # builders del contexto
cotizaciones/lib/card-variables/{usa,china,office}.ts # el catálogo
cotizaciones/lib/card-template-validate.ts      # validador TS (§9)
cotizaciones/queries/card-template-versions.ts  # espejo de queries/formula-versions.ts
cotizaciones/components/card-templates/         # el editor (espejo de components/formulas/)
configuracion/actions/card-template-actions.ts  # espejo de actions/formula-actions.ts
```

`quote-card-template/`, no `quote-card/`: ya existe
`cotizaciones/components/quote-card.tsx` (la tarjeta del listado/accordion,
sin relación con esto — usa `resolveExportTemplate` para exportar, no lo
reemplaza). Un directorio `quote-card/` con su propio `index.ts` colisiona en
la resolución de módulos con ese archivo sibling (Node/webpack prefieren el
archivo); se descubrió al correr el renderer nuevo por primera vez (invocaba
el componente equivocado). Nombre corregido en la etapa 3.

El reparto copia el que ya existe para fórmulas: **la pantalla de admin vive en
`cotizaciones/components/` y la monta la página de `/configuracion`**, igual que
`FormulasAdmin`. Ninguna dirección de dependencia nueva.

Una nota de carga de datos: el listado renderiza la tarjeta sólo al compartir,
pero la definición tiene que estar disponible para las cotizaciones de la
página. Se trae con un `.in('id', ids)` **acotado a los ids de la página ya
paginada** — la regla del `CLAUDE.md`, que acá aplica literal: nunca un
`.in()` armado con todos los ids accesibles.

---

## 6. Versionado y congelado

### 6.1 La tabla

Espejo exacto de `quote_formula_versions`, con `definition jsonb` en lugar de
`params jsonb` y sin `flags`:

```sql
create table public.quote_card_template_versions (
  id                uuid primary key default extensions.uuid_generate_v4(),
  import_source     text not null,
  version           integer,                    -- se asigna AL PUBLICAR
  status            text not null default 'draft',
  definition        jsonb not null,
  label             text,
  note              text,
  source_version_id uuid,
  created_by        uuid,                       -- sin FK a profiles, a propósito
  created_at        timestamptz not null default now(),
  published_by      uuid,
  published_at      timestamptz,
  superseded_at     timestamptz,
  constraint qctv_import_source_chk check (import_source in ('usa','china','office')),
  constraint qctv_status_chk        check (status in ('draft','published','archived')),
  constraint qctv_published_shape_chk check (
    (status = 'draft'  and version is null     and published_at is null) or
    (status <> 'draft' and version is not null and published_at is not null)),
  constraint qctv_note_required_chk check (
    status = 'draft' or (note is not null and length(btrim(note)) > 0))
);

create unique index qctv_one_draft_uq     on public.quote_card_template_versions (import_source) where status = 'draft';
create unique index qctv_one_published_uq on public.quote_card_template_versions (import_source) where status = 'published';
create unique index qctv_source_version_uq on public.quote_card_template_versions (import_source, version) where version is not null;
-- necesario para colgar la FK compuesta desde quotes
create unique index qctv_id_source_uq     on public.quote_card_template_versions (id, import_source);

alter table public.quotes add column card_template_version_id uuid;
alter table public.quotes add constraint quotes_card_template_version_fk
  foreign key (card_template_version_id, import_source)
  references public.quote_card_template_versions (id, import_source);
```

Las tres RPC —`quote_card_template_save_draft`, `_publish`,
`_discard_draft`— son copia mecánica de sus hermanas de fórmula:
`SECURITY DEFINER`, `assert_authenticated()` + `assert_not_blocked()`,
`admin`/`owner` adentro, `for update` sobre el borrador y sobre la publicada,
`p_expected_published_id` comparado con `is distinct from`, nota obligatoria al
publicar, archivar la vigente y promover el borrador **in-place** (mismo id,
`status: 'published'`), y una fila en `audit_logs`. RLS: `SELECT` para
`authenticated`, y **ninguna política de escritura** — igual que hoy, los
únicos caminos de escritura son las tres RPC.

Cargar una versión vieja en el borrador (el "volver atrás" del editor, etapa 6) **no es una cuarta RPC**: es `quote_card_template_save_draft` con
`p_source_version_id` apuntando a esa versión — exactamente
`loadFormulaVersionIntoDraft` con la fórmula. Si `p_source_version_id` no se
pasa, el borrador nuevo sale de la publicada vigente (o la conserva si ya
había uno).

Dos detalles de implementación que ya sabemos:

- `audit_logs.action` es el enum `log_action`. Hace falta un valor nuevo
  (`quote_card_template_updated`) y **va en su propia migración**: Postgres no
  deja usar un valor de enum en la misma transacción en que se agrega.
  Reusar `quote_constants_updated` etiquetaría el cambio como «Fórmula de
  cotización actualizada» en la bitácora, que es mentira.
- `actividad/lib/target-table-labels.tsx` necesita su entrada
  (`quote_card_template_versions: 'Plantilla de cotización'` + ícono), y
  `quote-field-labels.ts` la suya para `card_template_version_id`, o el
  historial de la cotización muestra el nombre crudo de la columna.

### 6.2 Qué congela y qué no

La versión congela la **forma**: filas, textos, colores, geometría. El
**contenido** ya estaba congelado por otra vía y no cambia: `china_snapshot`
para China, las columnas planas para USA y Oficina.

Dos cosas que siguen sin estar congeladas, y conviene no fingir lo contrario:

- **El logo.** `LOGO_SRC` es un archivo del build; si mañana cambia el
  logotipo, cambia en todas las tarjetas, incluidas las de 2026. Congelarlo
  exigiría guardar el binario por versión — desproporcionado.
- **El asesor de `/compartir/[quoteId]`.** Esa página pone `profile.full_name`
  de **quien está compartiendo**, no de quien creó la cotización, a propósito.
  No es una fuga: es una decisión que ya está tomada y documentada.

### 6.3 Cotizaciones sin versión de plantilla: fallback en lectura, no backfill

**Decisión: fallback en lectura.** `card_template_version_id IS NULL` resuelve
a la **v1 semilla del origen de esa cotización** — la fila con `version = 1`,
que por ser append-only nunca se edita y por lo tanto la referencia es estable.
No se hace backfill de las cotizaciones existentes.

Por qué, en orden de peso:

1. **El backfill no alcanza igual.** Entre el deploy de la migración y el
   deploy del código que escribe la columna hay una ventana en la que se crean
   cotizaciones con `NULL`. Eso obliga a tener el fallback **de todas formas**.
   Un fallback + un backfill es el fallback, con un UPDATE masivo de regalo.
2. **El backfill no puede correr.** `trg_quotes_enforce_final` es un
   `BEFORE UPDATE` que levanta `'Una cotización final sólo puede editarla un
administrador'` cuando `OLD.kind = 'final'` y `get_my_role()` no es
   admin/owner. En una migración `auth.uid()` es `NULL`, así que `get_my_role()`
   devuelve `NULL`, el `COALESCE(…, '')` no está en la lista y **el UPDATE
   aborta en la primera cotización final**. Habría que desactivar el trigger —
   junto con `trg_quote_revisions` y `trg_quotes_upd`— sobre la tabla más
   caliente del sistema, y volver a activarlos. Tres `DISABLE TRIGGER` en
   producción para no ganar nada.
3. **El backfill ensucia el historial.** `trg_quote_revisions` escribe una fila
   por UPDATE con diff no vacío. El backfill escribiría
   `card_template_version_id: { from: null, to: … }` en **cada** cotización
   existente, con `changed_by = NULL`, y esa fila aparece en la tab «Cambios»
   del drawer como una edición que nadie hizo.
4. **`NULL` dice algo cierto.** «Se emitió antes de que existieran las
   plantillas versionadas» es información real; escribirle un uuid la borra.

El costo del fallback es una rama en la lectura, para siempre. Se acota
escribiéndola **una sola vez**, en
`queries/card-template-versions.ts#resolveCardTemplate(quote)`, con el docstring
que explica por qué; ningún otro lugar mira `card_template_version_id` crudo.
Y una precisión que es la mitad de la decisión: el fallback cae a la **v1**,
nunca a «la publicada de hoy». Caer a la publicada haría que una cotización de
junio cambiara de aspecto el día que un admin publique una v2, que es
exactamente lo que este documento existe para impedir.

---

## 7. Las plantillas semilla y cómo se prueba que no cambió nada

### 7.1 Dónde viven las semillas

Las tres v1 se escriben **una sola vez, en TypeScript**, en
`cotizaciones/lib/card-templates/seed/{usa,china,office}.ts`, tipadas como
`QuoteCardDefinition`. Así el test de equivalencia puede importarlas sin base
de datos (el vitest de este repo corre en `node`, sin docker, y un test que se
skipea en silencio es una red que no existe).

La base recibe la misma definición por dos caminos, y los dos tienen que
coincidir con el TypeScript:

- la **migración** que crea la tabla, con el `jsonb` literal — inmutable, es
  historia;
- **`supabase/seed/01_base.sql`**, por el mismo motivo por el que hoy siembra
  las tres v1 de fórmula: `supabase db reset` corre las migraciones antes del
  seed, y en local es el seed quien realmente puebla. El precedente ya dice que
  los dos tienen que moverse juntos.

Para que no diverjan, el bloque del seed se **genera** (`pnpm gen:card-seed`)
desde la constante de TypeScript, y un test de frescura compara el sha256 del
archivo TS contra el guardado en el seed — misma mecánica que
`snapshot-freshness.test.ts`. No es "leer el texto de una migración" en el
sentido que la doctrina de `sql-parity` rechaza: aquella regla es sobre SQL
**deparseado por Postgres**, cuyo formato no controlamos. Acá el literal lo
escribimos nosotros con un generador.

### 7.2 La verificación de equivalencia, automática

El criterio: **igualdad de HTML renderizado, no de PNG.** Comparar imágenes es
frágil (el rasterizado de fuentes cambia entre plataformas y versiones de
Chrome) y además mediría lo que hace `html-to-image`, no lo que hace este
cambio. El PNG es una función pura del HTML; si el HTML es idéntico, el PNG lo
es.

`card-template-parity.test.ts`, en `node`, sin jsdom:

```ts
for (const f of FIXTURES) {
  const legacy = renderToStaticMarkup(<LegacyCard data={f.exportData} />)
  const nuevo = renderToStaticMarkup(
    <QuoteCard definition={SEED[f.source]} context={f.context} />,
  )
  expect(nuevo).toBe(legacy)
}
expect(FIXTURES.length).toBe(N) // que nadie borre un caso sin darse cuenta
```

La matriz de fixtures, que es donde está el trabajo real:

| Origen  | Casos                                                                                                                                                                                                                                  |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Los 3   | `exchangeMode` ∈ {`both`, `official`, `blue`, `unified`} × `showBob` ∈ {true, false} × `hideCurrency` ∈ {true, false}                                                                                                                  |
| USA     | `vehicleType` ∈ {`auto`, `moto`, `hybrid`, `usa_chile`} × `kind` ∈ {`preliminary`, `final`}; cuenta especial USA on/off; garantía on/off; `transfer_percent` ≠ 0 (para el `{{…                                                         | pct0}}` de la descripción) |
| China   | con y sin grupo de póliza; snapshot **sin** `deconsolidation`/`land_transport` (el caso pre-`20260917150000`); snapshot con todos los valores en 0; `china_snapshot = null`; **primer grupo vacío** (la divergencia declarada en §3.3) |
| Oficina | con y sin descuento; con y sin `total_bob_official`; modo `official` (donde el Bs mostrado no coincide con la columna, a propósito)                                                                                                    |

Dos reglas para cuando el test falle:

- **Si la única diferencia es espacio en blanco colapsable** (el caso conocido:
  `"Asesor:"` contra `"Asesor: "` cuando el asesor viene vacío), se corrige el
  texto de la semilla. **No** se afloja la comparación a HTML normalizado: la
  comparación exacta es lo único que hace que este test valga algo.
- **El caso «primer grupo vacío» va a diferir a propósito** (§3.3). Se afirma
  con el valor NUEVO y un comentario que explica por qué, para que sea una
  decisión y no una deriva.

Un tercer hallazgo de la etapa 3, que no encaja en esas dos reglas pero
tampoco es una deriva silenciosa — documentado acá porque el renderer (no la
semilla) lo resuelve, y quien lo toque después necesita saber por qué existe:

- **El orden de las propiedades del atributo `style` importa**, porque
  `renderToStaticMarkup` lo serializa respetando el orden de inserción del
  objeto (verificado, no está documentado por React). Las tres tarjetas
  legadas construyen ese orden a mano y NO son consistentes entre sí ni
  puertas adentro: la fila 1 de cabecera escribe `fontWeight` antes que
  `fontSize` y `color` después; la fila 2 también antepone `fontWeight` pero
  con `color` primero; el resto pospone `fontWeight` a `fontSize`. El mismo
  patrón aparece en si `text-align` se escribe o no cuando vale `left` (la
  mayoría de los roles no lo escriben, pero `totalLabel`/`bobLabel` de
  China/Oficina y el `Asesor:` combinado de esos dos orígenes sí), y en si
  `colSpan`/`rowSpan` van en ese orden o al revés (el aside de un grupo
  siempre `rowSpan` primero; el aside del bloque de totales lo hace igual en
  USA pero al revés en China/Oficina). El renderer (`quote-card-template/
style.ts`) reproduce esto con tres "shapes" fijos de emisión y una lista
  chica de excepciones por nombre de rol — es fidelidad histórica de tres
  componentes escritos a mano por separado, no una propiedad del esquema, y
  desaparece con las tres tarjetas legadas en la etapa 6 (§7.3).
- **`color: '#111'` (3 dígitos) de las tres tarjetas legadas**, resuelto en la
  etapa 6: mientras la paridad byte a byte contra `client-quote-result-image.tsx`
  fue el test que mandaba, la semilla TS necesitaba preservar `'#111'` literal
  (`palette.ink-soft`) para que `renderToStaticMarkup` diera exactamente el
  mismo string que la tarjeta legada, aunque la migración/el seed SQL ya
  escribían `#111111` para ese mismo token. Con las tres tarjetas legadas
  borradas (§7.3) esa paridad dejó de ser el criterio, así que la divergencia
  perdió su única razón de ser: la semilla TS se normalizó a `#111111` (igual
  que la migración y el seed SQL siempre tuvieron) y `validateCardDefinition`
  volvió al `^#[0-9A-Fa-f]{6}$` estricto, igual a `validate_quote_card_definition`
  (§9.2). Ya no hay dos grafías para el mismo color en ningún lado.

### 7.3 Después de borrar los componentes viejos

Cuando en la etapa 5 (§10) desaparezcan los tres `client-quote-result-image.tsx`,
este test se queda sin contra qué comparar. En ese mismo commit se reemplaza
por un **golden file**: el HTML de cada fixture, commiteado, contra el que se
compara el renderer. Deja de probar «es igual a lo de antes» y pasa a probar
«no cambió desde que se aprobó» — que es lo que hace falta de ahí en adelante,
cuando lo que se toque sea el renderer y no las plantillas.

---

## 8. Lo que impone `html-to-image` (y lo que por eso el editor no puede permitir)

`quote-card-rasterizer.tsx` captura con
`toPng(node, { cacheBust: true, pixelRatio: 2, width: node.scrollWidth, height: node.scrollHeight })`.
De ahí salen restricciones que no son estéticas: son la diferencia entre una
imagen correcta y una imagen rota mandada por WhatsApp.

### 8.1 Las cinco restricciones duras

| Restricción                                                                                                                                            | Qué puede hacer el editor                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| El ancho capturado es `scrollWidth`. Con `tableLayout: fixed` y un `colgroup`, el ancho es determinista sólo si los anchos suman el total              | **Cambiar anchos, sí; romper la suma, no.** El validador exige `Σ columns.width === definition.width`, enteros |
| `html-to-image` serializa el DOM a un `foreignObject` inlineando estilos computados. `var(--…)`, `color-mix()` y `oklab` no sobreviven de forma fiable | La `palette` es **hex literal y nada más**. Sin tokens del tema, sin modo oscuro                               |
| Las fuentes web hay que embeberlas; las del sistema no                                                                                                 | `fontFamily` tiene un único valor permitido. **No hay selector de tipografía**                                 |
| Cada `<img>` tiene que resolverse en el momento de la captura; por eso el logo llega como data URL                                                     | `{ kind: 'logo' }` y nada más. **No se pueden subir imágenes a la plantilla** en v1                            |
| `pixelRatio: 2` sobre 960 px ⇒ PNG de 1920 px de ancho; el alto crece con las filas                                                                    | Tope **blando** de ~40 filas de ítem: el validador avisa, no bloquea                                           |

Una consecuencia que conviene decir en voz alta porque parece una violación del
`CLAUDE.md` y no lo es: **la regla del token `-ink` para texto no aplica acá**.
Esa regla existe porque los hues base del tema no conmutan con el modo oscuro.
Esta tarjeta no es UI: es un documento de paleta fija que se rasteriza a un PNG
sobre fondo blanco. No tiene modo oscuro y no puede tenerlo.

### 8.2 Lo que el editor sí puede hacer

Texto de cualquier celda · qué variable lee · el formato de ese valor · colores
de fondo y de texto (de la paleta o agregando un color a la paleta) · agregar,
quitar y reordenar filas dentro de un grupo · agregar, quitar y reordenar
grupos · el plazo y el rótulo de tipo de cambio de cada grupo · la nota del
total, la nota referencial y las filas opcionales del pie · los anchos de las
columnas · el tamaño de fuente **dentro de 10–28** y el peso entre los cuatro
valores permitidos.

### 8.3 Si el admin agrega una columna: qué pasa con el `colgroup` y con los `colSpan`

Ésta es la pregunta que decide el esquema, y la respuesta es el §3.1: **en la
definición no existe ningún `colSpan` numérico**. Cada celda declara
`span: [desdeColumna, hastaColumna]` por id, y el renderer traduce a entero
contando posiciones en `definition.columns`. Con eso:

1. **El `colgroup` es derivado.** Se emite un `<col>` por elemento de
   `columns`, con su `width`. Nunca puede desincronizarse del número de
   columnas, porque es la misma lista.
2. **Una columna insertada DENTRO de un rango se absorbe sola.** Insertar
   entre `exchange` y `rate` hace que la celda «Tipo $ Cambio»
   (`['exchange','rate']`) y el `aside` de cada grupo pasen de `colSpan={2}` a
   `colSpan={3}` sin que nadie los toque. Es exactamente el comportamiento que
   se quiere de las celdas fusionadas de tipo de cambio.
3. **Una columna insertada FUERA de todo rango deja un hueco**, y ahí está la
   parte honesta: el título (`['label','description']`), los totales y la
   garantía no la cubren. El validador de grilla (§9.1) lo detecta y nombra la
   fila y la columna descubierta; el editor no deja publicar hasta que cada
   fila diga qué pone ahí.
4. **Las filas de ítem se arreglan solas.** `ItemRow.cells` es un mapa por id
   de columna, así que la operación «agregar columna» del editor inserta una
   celda `{ kind: 'blank' }` en cada fila de cada grupo — como hace una planilla
   al insertar una columna. Es la razón por la que `cells` es un mapa y no una
   tupla posicional.
5. **El ancho hay que sacarlo de algún lado.** El editor no deja crear una
   columna sin decir de qué columna sale el ancho (o redistribuir), porque
   `Σ width === 960` es obligatorio. Es una restricción visible en la UI, no un
   error después de guardar.

Y el corolario: `definition.width` es `960` fijo en v1. Cambiarlo es una
decisión de producto (cambia el tamaño de todo lo que se compartió hasta hoy y
el encuadre en el editor Konva de `share`), no una perilla de configuración.

---

## 9. Validación

Tres capas, con el mismo reparto que ya tiene la fórmula: **TypeScript es UX,
Postgres es el candado, y el renderer no se cae nunca.**

### 9.1 Capa 1 — `validateCardDefinition(def)` en TypeScript

Corre en el editor mientras se escribe, y otra vez en la action antes de llamar
a la RPC. Es la única que entiende la definición entera.

| Falla                                                                                                                                   | Qué hace                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Los `colSpan` no cierran**                                                                                                            | **Simulación de grilla**: matriz de ocupación fila × columna, teniendo en cuenta los `rowSpan`. Rechaza si queda una celda descubierta o dos celdas pisándose, nombrando fila y columna |
| `Σ columns.width ≠ definition.width`, o un ancho ≤ 0                                                                                    | Rechaza, diciendo cuánto sobra o falta                                                                                                                                                  |
| **Color inválido**: un valor de `palette` que no sea `^#[0-9A-Fa-f]{6}$`                                                                | Rechaza                                                                                                                                                                                 |
| Una celda referencia un `ColorToken` que no está en `palette`                                                                           | Rechaza, nombrando el token                                                                                                                                                             |
| Una celda referencia un `StyleId` que no está en `styles`                                                                               | Rechaza                                                                                                                                                                                 |
| **Fila sin variable**: una celda `{ kind: 'value' }` sin `variable`, o un `hideWhen` de tipo `zero`/`absent`/`flagFalse` sin `variable` | Rechaza                                                                                                                                                                                 |
| Una `variable` que no está en el catálogo del origen                                                                                    | Rechaza (§4.2)                                                                                                                                                                          |
| Una fila puramente de texto y sin reglas de ocultar                                                                                     | **Válida**: es `TOTAL BOLIVIANOS:`. No todo lo que no tiene variable está mal                                                                                                           |
| `fontSize` fuera de 10–28, `fontWeight` fuera del enum                                                                                  | Rechaza                                                                                                                                                                                 |
| Más de ~40 filas de ítem, o un texto de más de ~200 caracteres en una celda sin `wrap`                                                  | **Avisa**, no bloquea                                                                                                                                                                   |
| `definition.source ≠` la columna `import_source`                                                                                        | Rechaza                                                                                                                                                                                 |

### 9.2 Capa 2 — `validate_quote_card_definition(p_source, p_definition)` en SQL

Llamada desde las tres RPC, igual que `validate_quote_formula_params`. Es el
candado real porque PostgREST expone las RPC al navegador.

**No reimplementa la simulación de grilla.** Duplicar ese algoritmo en plpgsql
es garantía de deriva, y su modo de falla —una tarjeta con un hueco— es
cosmético. Lo que sí valida, porque su modo de falla es peor:

- `schema = 1` y `source = p_source`;
- `definition` es un objeto con exactamente las claves de nivel superior
  esperadas, ninguna de más;
- toda entrada de `palette` matchea `^#[0-9A-Fa-f]{6}$`;
- todo `ColorToken` y todo `StyleId` referenciados existen;
- `Σ columns.width = width`, `width = 960`, ids de columna únicos;
- toda `variable` pertenece al allowlist del origen — que en SQL es un array
  literal, espejo del catálogo de TypeScript, **exactamente igual a como hoy
  `validate_quote_formula_params` espeja `FORMULA_KEYS_BY_SOURCE`**;
- topes de tamaño: cantidad de columnas, de grupos, de filas, y bytes del
  `jsonb`.

Riesgo residual, dicho sin adornos: alguien que llame la RPC a mano puede
publicar una plantilla con un hueco de grilla. Es admin u owner — la misma
persona que ya puede publicar una fórmula que cambia todos los precios — y el
daño es una tarjeta fea que el renderer degrada (§9.3).

### 9.3 Capa 3 — el renderer, defensivo

Nunca lanza, nunca pinta `NaN`:

- token de color desconocido → el color del estilo del rol; `StyleId`
  desconocido → un estilo neutro;
- variable ausente → fila oculta si hay regla, `—` si no (§4.3);
- fila con columnas sin cubrir → se completa con celdas vacías; fila que se
  pasa → se recorta la última;
- todo lo anterior se acumula en la lista de diagnósticos, que se ve en el
  editor y en `verify:card-templates`, **jamás en la tarjeta del cliente**.

### 9.4 Una plantilla publicada que quedó incoherente

Hay que separar dos cosas que suenan parecidas:

- **Cambió la fórmula.** No pasa nada. La plantilla no nombra parámetros de
  fórmula, nombra resultados (§2.1). Publicar una v9 de la fórmula de China no
  puede volver incoherente ninguna plantilla.
- **Cambió el motor** y una variable dejó de existir (se quitó un campo de
  `ChinaSnapshot`, por ejemplo). Ahí sí. La secuencia es: el
  `satisfies Record<keyof …>` del catálogo **rompe la compilación** y obliga a
  quien saca el campo a decidir qué hace con él. Para las plantillas ya
  publicadas y archivadas que lo nombraban, `pnpm verify:card-templates` las
  lista, y mientras tanto el renderer las degrada a `—` o a fila oculta. **No
  se despublica nada automáticamente**: una plantilla publicada es el aspecto
  con el que se están emitiendo cotizaciones hoy, y apagarla sola dejaría al
  cotizador sin tarjeta.

Y el momento donde esto se ve antes de que duela: el modal de publicar. Espeja
a `PublishConfirmModal` (nota obligatoria + antes/después sobre una cotización
de referencia) y suma lo propio de una plantilla: **la tarjeta renderizada con
esa cotización real**, al lado de la que produce la versión vigente, con la
lista de diagnósticos debajo. Publicar sin haber visto el resultado deja de ser
posible.

---

## 10. Plan de despliegue por etapas

La regla de corte: **en ningún commit intermedio producción ve una tarjeta
distinta de la de hoy**, salvo en el commit que enciende el renderer — y ése
está cubierto por el test de paridad (§7.2) y por un fallback.

| Etapa | Qué entra                                                                                                                                                                                                                                                            | Qué ve producción                                                       | Cómo se revierte                                        |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------- |
| **1** | Migración del valor de enum `quote_card_template_updated` (sola, por la restricción de transacción)                                                                                                                                                                  | Nada. Ningún lector                                                     | Trivial                                                 |
| **2** | Migración de la tabla + índices + RLS + las tres RPC + `validate_quote_card_definition` + la columna `quotes.card_template_version_id` (nullable) + FK compuesta + las tres v1 semilla + el bloque generado de `supabase/seed/01_base.sql`                           | Nada. Nadie lee la tabla ni la columna                                  | La tabla queda huérfana, sin efecto                     |
| **3** | El tipo, el renderer, los builders de contexto, el catálogo, el validador TS y **el test de paridad**. `resolveExportTemplate` sigue devolviendo los tres componentes viejos                                                                                         | **Nada**: el renderer sólo existe en los tests                          | Revertir el commit                                      |
| **4** | `resolveExportTemplate` pasa a devolver el renderer, alimentado con la v1 leída de la base. Fallback **explícito y temporal** al componente viejo si la definición no carga o no valida                                                                              | Idéntico a hoy — garantizado por la etapa 3                             | Un archivo                                              |
| **5** | Las seis actions (`saveQuote`/`saveChinaQuote`/`saveOfficeQuote` + los tres update) escriben `card_template_version_id` con la versión publicada del origen                                                                                                          | Idéntico: la única versión publicada es la v1                           | Un archivo; el fallback cubre                           |
| **6** | El editor en `/configuracion/cotizacion` (borrador/publicar/historial/vista previa), las actions, `verify:card-templates`. Se borran los tres `client-quote-result-image.tsx` y el fallback de la etapa 4; el test de paridad se reemplaza por el golden file (§7.3) | Sigue igual **hasta que un admin publique una v2** — que es el objetivo | Despublicar es publicar una copia de la v1, append-only |

Notas de las etapas que tienen trampa:

- **Etapa 2 y el seed.** La migración siembra las v1 con el `WHERE NOT EXISTS`
  del precedente, y `supabase/seed/01_base.sql` repite el bloque por el orden
  de `db reset`. Los dos se mueven juntos, siempre.
- **Etapa 4 y el fallback.** Es una red con fecha de vencimiento, y esa fecha
  es la etapa 6. Un fallback permanente que cambia de renderer en silencio
  esconde exactamente el problema que hay que ver.
- **Etapa 5 y las cotizaciones viejas.** No hace falta hacer nada: el fallback
  de lectura (§6.3) ya las resuelve a la v1, y va a seguir resolviéndolas
  después de la etapa 6.
- **Etapa 6 y el primer cambio real.** La primera v2 de verdad conviene que sea
  algo chico y visible (arreglar «GRUA» → «Grúa», «exportacion» → «exportación»
  en China). Es la prueba de punta a punta que ningún test da: un admin edita,
  publica, y una cotización nueva sale distinta mientras las viejas no se
  mueven.

Después de cada etapa: `pnpm typecheck` + `pnpm run lint` + `pnpm build` en
cero, y en las etapas 2 y 6 además `pnpm gen:types` y `pnpm gen:sql-snapshot`
(el snapshot guarda el sha de las migraciones; sin regenerarlo,
`snapshot-freshness.test.ts` queda en rojo a propósito).

¿Entran las tres RPC nuevas al manifiesto de `sql-parity`? **Sí, las tres, más
`validate_quote_card_definition`.** El motivo es el mismo por el que están las
de fórmula: el control optimista con `expected_published_id` y el gate
`admin`/`owner` son reglas que un refactor puede aflojar sin que se note, y el
allowlist de variables en SQL tiene que poder compararse contra el catálogo de
TypeScript.

**La etapa 6 tuvo una segunda pasada.** El editor de "ocho paneles de
formulario" que describe esta etapa se rediseñó completo en
`docs/rediseno/plantillas-tarjeta-plan.md` (14 commits): manipulación
directa sobre la tarjeta, con un inspector contextual por tipo de nodo, en
vez de paneles separados por sección. No cambió nada de lo que este
documento fija — ni el esquema (§3), ni el renderer único (§5), ni el
versionado (§6), ni la validación en sus dos capas (§9): ese plan lo
verifica en cada commit con `git diff --exit-code` sobre los archivos que
este documento describe. Sí encontró y documentó (sin arreglarlos, con
dirección explícita en `docs/DECISIONES.md`, 2026-09-19) dos hallazgos que
tocan a este documento: la v1 real no es la semilla TypeScript (§7.1, la
nota de `01_base.sql` estaba mal) y volver a guardar una cotización
re-clava su plantilla a la publicada vigente (consecuencia de la etapa 5
de esta tabla, no algo que el rediseño haya cambiado).

---

## 11. La decisión más riesgosa, con su alternativa

De todo lo anterior, la que más compromete es **§2.2: que la plantilla sea
dueña de la estructura** (cuántos grupos, cuántas filas, qué variable lee cada
una). Es la que no se puede deshacer barato: define el esquema, el editor, el
validador y el modelo de riesgo entero.

### Alternativa A — Plantilla declarativa completa (la recomendada)

La plantilla define columnas, grupos, filas, variables, textos y colores. El
código sólo produce el contexto.

**Contras reales:**

- Un admin puede publicar una tarjeta que dice «COMPRA EN CHINA» y lee
  `policy_usd`. Ningún test lo atrapa: las dos son variables válidas del
  origen. La única defensa es la vista previa obligatoria del modal de
  publicar.
- Hay que construir y mantener un mini motor de layout: resolución de spans,
  simulación de grilla, formatos, lookups, diagnósticos.
- El editor es una pantalla grande (grilla de filas + paleta + columnas + vista
  previa), no un formulario.
- La superficie de validación es la más ancha de este documento (§9).

### Alternativa B — Estructura fija en código, plantilla sólo de textos y colores

Los grupos y las filas siguen definidos en TypeScript (como hoy); la plantilla
versionada guarda únicamente el rótulo, la descripción, el plazo, la nota, el
disclaimer y los colores de cada fila/grupo ya existente.

**Contras reales:**

- **No cumple el objetivo.** «Filas y columnas custom» es el pedido, y esto no
  lo da: agregar una fila sigue siendo un deploy, que es exactamente el dolor
  que originó el trabajo (`20260917150000` otra vez).
- Deja un modelo a medias que hay que volver a migrar después, con plantillas
  publicadas encima y cotizaciones colgadas de ellas — o sea, la migración
  difícil se hace igual, más tarde y con datos reales de por medio.
- La frontera «qué es texto y qué es estructura» se discute en cada pedido: la
  descripción de transporte de USA depende del tipo de vehículo, así que ya es
  medio estructura.

**Contra a favor de B, que es real:** el riesgo por publicación es mucho menor,
y el trabajo es quizá un tercio.

### Recomendación: A, con dos guardarraíles que la hacen soportable

1. **El vocabulario cerrado de §3.** Sin CSS libre, sin expresiones, sin
   `colSpan` a mano, sin imágenes, sin tipografías. El admin tiene libertad
   total sobre texto y color, y libertad acotada sobre geometría. Ésa es la
   diferencia entre «un editor de plantillas» y «un editor de HTML en
   producción».
2. **Publicar exige haber visto el resultado.** El modal de publicar (§9.4)
   renderiza la plantilla nueva contra una cotización real del origen, al lado
   de la vigente, con los diagnósticos debajo. `PublishConfirmModal` ya hace
   justo esto para la fórmula; acá es más fácil, porque el «después» de una
   plantilla es literalmente una imagen.

El argumento de fondo: el peor daño que una plantilla puede hacer es una
tarjeta fea (§2.1). Ese techo es lo que vuelve aceptable el riesgo extra de A,
y es también el motivo por el cual la misma libertad sería inaceptable del lado
de la fórmula — donde el peor daño es un precio equivocado, y por eso allá no
hay motor de expresiones y no lo va a haber.

---

## 12. Fuera de alcance

La vista de avalúo (`lib/quote-appraisal.ts` + `quote-appraisal-amounts.ts`)
**no entra**: tiene otro reparto de tramos, otro soporte (PDF paginado, no un
PNG de 960 px) y su propio contrato de tipos en `share/lib/`; a futuro podría
absorberse con el mismo modelo —contexto plano + definición versionada— pero
exigiría un segundo juego de primitivas para la barra apilada y los subtotales,
y esa decisión no se toma acá.
