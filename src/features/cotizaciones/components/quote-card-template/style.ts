import type { CSSProperties } from 'react'
import type {
  CellStyle,
  Content,
  QuoteCardDefinition,
  StyleOverride,
} from '@/features/share/quote-card-definition'

/** Estilo neutro para un `StyleId` que la definición no declara (§9.3: el
 *  renderer nunca lanza por una referencia rota). */
const FALLBACK_STYLE: CellStyle = {
  bg: '__fallback_bg__',
  fg: '__fallback_fg__',
  fontSize: 14,
  fontWeight: 400,
  align: 'left',
  padding: [5, 10],
}
const FALLBACK_BG_HEX = '#ffffff'
const FALLBACK_FG_HEX = '#1a1a1a'

function resolveColor(
  definition: QuoteCardDefinition,
  token: string,
  fallbackHex: string,
): string {
  if (token === '__fallback_bg__' || token === '__fallback_fg__') {
    return fallbackHex
  }
  return definition.palette[token] ?? fallbackHex
}

const TEXT_ALIGN: Record<CellStyle['align'], CSSProperties['textAlign']> = {
  left: 'left',
  center: 'center',
  right: 'right',
}

/**
 * Las tres tarjetas legadas no construyen el `style` de una celda con un
 * único orden de propiedades: `headerCell` (fila 1: fecha/categoría/asesor)
 * escribe `fontWeight` antes que `fontSize` y `color` DESPUÉS de `fontSize`;
 * `titleCell`/`tipoCambioHeader`/`plazosHeader` (fila 2) también escriben
 * `fontWeight` antes que `fontSize`, pero `color` ANTES de los dos; el resto
 * (ítems, totales, pie) escribe `color`, `fontSize`, `fontWeight` en ese
 * orden. Como `renderToStaticMarkup` serializa el atributo `style` respetando
 * el orden de inserción del objeto (verificado empíricamente — no lo ordena),
 * el test de paridad (§7.2) exige reproducir esto exactamente: de ahí los
 * tres "shapes". Es un detalle de fidelidad histórica de tres componentes
 * escritos a mano de forma independiente, no una propiedad del esquema —
 * desaparece con las tres tarjetas legadas en la etapa 6 (§7.3).
 */
export type StyleShape = 'header-meta' | 'header-title' | 'body'

/**
 * Los pocos roles donde, con `align: 'left'`, la tarjeta legada NUNCA fijó
 * `text-align` (confía en el default del navegador) en vez de escribirlo
 * explícito. Es la contracara del caso anterior: mismo motivo (fidelidad
 * histórica), affecta sólo a estos 4 nombres de estilo. Nótese que otros
 * roles alineados a la izquierda (`totalLabel`/`bobLabel` en China/Oficina,
 * `headerAdvisor` combinado en China/Oficina) SÍ lo escriben explícito
 * — no hay una regla general "align:left ⇒ omitir", sólo esta lista.
 */
const OMIT_TEXT_ALIGN_WHEN_LEFT = new Set([
  'itemLabel',
  'itemDescription',
  'note',
  'headerDate',
])

/**
 * Resuelve un `StyleId` + `override` opcional a `CSSProperties`. Las
 * propiedades de TEXTO (color/fontSize/fontWeight/textAlign/…) sólo se
 * emiten para contenido que efectivamente pinta texto: una celda `blank` no
 * emite ninguna, y una celda `logo` sólo agrega `textAlign` (para centrar el
 * `<img>`) — igual que las tres tarjetas legadas, que nunca les fijan color o
 * tamaño de fuente porque no pintan texto.
 */
export function resolveCellStyle(
  definition: QuoteCardDefinition,
  styleId: string,
  override: StyleOverride | undefined,
  contentKind: Content['kind'],
  shape: StyleShape = 'body',
): CSSProperties {
  const style = definition.styles[styleId] ?? FALLBACK_STYLE
  const bgToken = override?.bg ?? style.bg
  const fgToken = override?.fg ?? style.fg

  const gridHex = resolveColor(definition, definition.grid, '#1a1a1a')
  const [paddingV, paddingH] = style.padding

  const borderWidth = style.borderWidth ?? 1
  const css: CSSProperties = {
    border: borderWidth === 0 ? 'none' : `${borderWidth}px solid ${gridHex}`,
    padding: `${paddingV}px ${paddingH}px`,
    fontFamily: definition.fontFamily,
    verticalAlign: 'middle',
    background: resolveColor(definition, bgToken, FALLBACK_BG_HEX),
  }

  if (contentKind === 'blank') {
    return css
  }

  if (contentKind === 'logo') {
    css.textAlign = TEXT_ALIGN[style.align]
    return css
  }

  const fgHex = resolveColor(definition, fgToken, FALLBACK_FG_HEX)
  const showTextAlign =
    style.align !== 'left' || !OMIT_TEXT_ALIGN_WHEN_LEFT.has(styleId)

  if (shape === 'header-meta') {
    css.fontWeight = style.fontWeight
    css.fontSize = style.fontSize
    css.color = fgHex
    applyWrap(css, style)
    if (showTextAlign) {
      css.textAlign = TEXT_ALIGN[style.align]
    }
    if (style.lineHeight != null) {
      css.lineHeight = style.lineHeight
    }
    return css
  }

  if (shape === 'header-title') {
    css.color = fgHex
    css.fontWeight = style.fontWeight
    css.fontSize = style.fontSize
    // `title` (la única fila 2 con `letterSpacing`) lo escribe ANTES de
    // `textAlign` en China/Oficina, y DESPUÉS en USA — mismo motivo que el
    // resto de este archivo: fidelidad byte a byte con tres componentes
    // escritos a mano de forma independiente.
    if (definition.source === 'usa') {
      css.textAlign = TEXT_ALIGN[style.align]
      if (style.letterSpacing != null) {
        css.letterSpacing = style.letterSpacing
      }
    } else {
      if (style.letterSpacing != null) {
        css.letterSpacing = style.letterSpacing
      }
      css.textAlign = TEXT_ALIGN[style.align]
    }
    if (style.lineHeight != null) {
      css.lineHeight = style.lineHeight
    }
    return css
  }

  css.color = fgHex
  css.fontSize = style.fontSize
  css.fontWeight = style.fontWeight
  if (showTextAlign) {
    css.textAlign = TEXT_ALIGN[style.align]
  }
  if (style.lineHeight != null) {
    css.lineHeight = style.lineHeight
  }
  if (style.tabularNums === true) {
    css.fontVariantNumeric = 'tabular-nums'
  }
  applyWrap(css, style)
  if (style.letterSpacing != null) {
    css.letterSpacing = style.letterSpacing
  }
  return css
}

function applyWrap(css: CSSProperties, style: CellStyle): void {
  if (style.wrap === true) {
    css.whiteSpace = 'normal'
  } else if (style.wrap === false) {
    css.whiteSpace = 'nowrap'
  }
}
