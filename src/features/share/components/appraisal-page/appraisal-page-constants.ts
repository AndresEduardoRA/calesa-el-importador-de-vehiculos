// Constantes compartidas por las dos páginas del informe de avalúo
// (`appraisal-summary-page.tsx` / `appraisal-detail-page.tsx`).

// 8.5in × 11in @ 96dpi — tamaño carta fijo. Igual criterio que el `WIDTH`
// fijo de la card vieja: html-to-image necesita dimensiones explícitas, y un
// tamaño fijo es lo que permite capturar cada página por separado y armar un
// PDF de páginas limpias en vez de cortar un canvas alto en franjas.
export const PAGE_WIDTH_PX = 816
export const PAGE_HEIGHT_PX = 1056
export const PAGE_MARGIN_PX = 48

export const FONT = 'Arial, Helvetica, sans-serif'
export const FONT_MONO =
  'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'

// Piso tipográfico del documento — dos niveles, como en cualquier informe
// impreso denso (una tabla financiera corre más chica que sus titulares):
//
// - `MIN_FONT_PX` (9pt = 12px a 96dpi): texto "de valor" — titulares, el
//   monto total, el nombre del vehículo. Es el default: cualquier nodo de
//   texto SIN un ancestro `data-text-role="label"` tiene que cumplir este
//   piso.
// - `MIN_LABEL_FONT_PX`: texto "de tabla/etiqueta" — filas de la tabla de
//   tramos, meta-fila, footer, kickers en mayúscula. Se marca explícitamente
//   con `data-text-role="label"` en el contenedor (ver `appraisal-summary-page.tsx`
//   / `appraisal-detail-page.tsx`); sin esa marca, un nodo nuevo por debajo de
//   `MIN_FONT_PX` cae en el piso alto por defecto — el marcador es opt-in, no
//   una forma de esquivar la medición.
export const MIN_FONT_PX = 12
export const MIN_LABEL_FONT_PX = 9

/**
 * Paleta hardcodeada (NO `var()` — html-to-image necesita colores computados
 * literales), traducida de `src/app/globals.css` en modo claro, porque el
 * documento es siempre de apariencia clara (artefacto de exportación tipo
 * papel, no participa del tema de la app).
 *
 * Regla dura de .claude/rules/ui.md: un hue del tema como color de TEXTO va con su
 * token `-ink`, nunca con el hue base — acá aplica igual aunque sean
 * literales: `copper`/`pine`/`rust` (los hues base) son SOLO para relleno
 * (swatches, segmentos de la barra), nunca para texto.
 *
 * `inkFaintFill` (`--color-ink-faint`, #717c93) mide 4.19:1 de contraste
 * sobre blanco — por debajo del piso de 4.5:1 de este documento. Por eso el
 * gris "mudo" de texto es `inkSoft` (7.79:1), y `inkFaintFill` se usa
 * exclusivamente como relleno de fondo, nunca como color de texto.
 */
export const DOC_COLOR = {
  ink: '#1c2333',
  inkSoft: '#48526b',
  inkFaintFill: '#717c93',
  line: '#e7e9ee',
  lineStrong: '#d3d7e0',
  copper: '#465fff',
  copperInk: '#3641f5',
  pine: '#027a48',
  pineInk: '#027a48',
  rust: '#f04438',
  rustInk: '#b42318',
} as const

// Color de relleno por tramo, en orden. Hasta 4 tramos (el máximo real, USA).
export const TRAMO_FILL = [
  DOC_COLOR.copper,
  DOC_COLOR.pine,
  DOC_COLOR.rust,
  DOC_COLOR.inkFaintFill,
] as const

// Piso visual de cada segmento de la barra apilada: un tramo ~0% no
// desaparece. Usado con `flex-shrink` en todos los hermanos para que el
// track siga sumando exactamente 100% de ancho pese al piso.
export const MIN_SEGMENT_WIDTH_PX = 3
