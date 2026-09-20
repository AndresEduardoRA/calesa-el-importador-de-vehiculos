import { format } from 'date-fns'
import { es } from 'date-fns/locale'
import { format12h } from '@/lib/dates'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  type ExchangeMode,
  type QuoteExchangeLabels,
} from './quote-settings'

export interface RateCardOptions {
  oficial: number
  paralelo: number
  format: 'square' | 'story'
  theme: 'light' | 'dark'
  disclaimer?: string
  /** `'unified'` dibuja un solo valor ("DÓLAR"), sin paralelo ni pill de
   * brecha. Default `'both'` — el layout de dos dólares de siempre. */
  mode?: ExchangeMode
  labels?: QuoteExchangeLabels
}

export type RateCardFormat = RateCardOptions['format']
export type RateCardTheme = RateCardOptions['theme']

export interface RateCardDimensions {
  width: number
  height: number
  padding: number
  /** Multiplica los gaps entre secciones (1 en square, >1 en story) — los
   * tamaños de fuente y bloques no escalan, solo el aire entre ellos. */
  airFactor: number
}

export interface RateCardPalette {
  bg: string
  ink: string
  gray: string
  line: string
  soft: string
  blue: string
  red: string
}

export interface RateCardLayout {
  width: number
  height: number
  padding: number
  topBarHeight: number
  headerTop: number
  headerBottom: number
  titleBaseline: number
  titleBottom: number
  subtitleBaseline: number
  subtitleBottom: number
  oficialLabelBaseline: number
  oficialValueBaseline: number
  oficialValueBottom: number
  separator1Y: number
  paraleloLabelBaseline: number
  paraleloValueBaseline: number
  paraleloValueBottom: number
  pillTop: number
  pillBottom: number
  footerSeparatorY: number
  disclaimerBaseline: number
}

/** Layout de `mode: 'unified'` — un solo bloque de valor, sin paralelo ni
 * pill de brecha. */
export interface RateCardLayoutUnified {
  width: number
  height: number
  padding: number
  topBarHeight: number
  headerTop: number
  headerBottom: number
  titleBaseline: number
  titleBottom: number
  subtitleBaseline: number
  subtitleBottom: number
  oficialLabelBaseline: number
  oficialValueBaseline: number
  oficialValueBottom: number
  footerSeparatorY: number
  disclaimerBaseline: number
}

const DEFAULT_DISCLAIMER = 'Dato informativo. No constituye una cotización.'
const LOGO_SRC = '/img/logo-text.png'

const LOGO_HEIGHT = 84
const LOGO_MAX_WIDTH = 480
const LOGO_PLACEHOLDER_WIDTH = 240
const LOGO_PLATE_GAP = 20
const LOGO_PLATE_RADIUS = 12
const LOGO_PLACEHOLDER_RADIUS = 8
const TOP_BAR_HEIGHT = 12
const PILL_HEIGHT = 64
const PILL_RADIUS = PILL_HEIGHT / 2
const PILL_PADDING_X = 24

const TITLE_FONT_SIZE = 46
const SUBTITLE_FONT_SIZE = 30
const LABEL_FONT_SIZE = 26
const VALUE_FONT_SIZE = 148
const VALUE_SUFFIX_FONT_SIZE = 40
const DATE_FONT_SIZE = 28
const GAP_LABEL_FONT_SIZE = 30
const DISCLAIMER_FONT_SIZE = 24

const ASCENT_RATIO = 0.75
const LINE_HEIGHT_NORMAL = 1.2
const LINE_HEIGHT_VALUE = 1.15

const TITLE_HEIGHT = Math.round(TITLE_FONT_SIZE * LINE_HEIGHT_NORMAL)
const SUBTITLE_HEIGHT = Math.round(SUBTITLE_FONT_SIZE * LINE_HEIGHT_NORMAL)
const LABEL_HEIGHT = Math.round(LABEL_FONT_SIZE * LINE_HEIGHT_NORMAL)
const VALUE_HEIGHT = Math.round(VALUE_FONT_SIZE * LINE_HEIGHT_VALUE)
const SEPARATOR_HEIGHT = 2

// Gaps "base" (format: 'square', airFactor 1) — se multiplican por
// dims.airFactor para separar más las secciones en 'story'.
const GAP_HEADER_TITLE = 28
const GAP_TITLE_SUBTITLE = 14
const GAP_SUBTITLE_LABEL = 36
const GAP_LABEL_VALUE = 4
const GAP_VALUE_SEPARATOR = 28
const GAP_SEPARATOR_LABEL = 28
const GAP_VALUE_PILL = 32
const GAP_PILL_SEPARATOR = 32
const GAP_SEPARATOR_DISCLAIMER = 5

/** Modo unificado: del único bloque de valor al separador del footer. No hay
 * segundo dólar ni pill que dibujar ahí, pero se reserva el mismo espacio
 * que ocupan en modo `'both'` (ver `computeLayout`) para que el footer caiga
 * a la misma altura en los dos modos — la marca queda consistente aunque
 * cambie cuántos dólares se muestran, en vez de un footer flotando distinto
 * por cuenta. Separado en parte fija (alturas de bloque, no escalan con
 * `airFactor`) y parte escalada (gaps entre secciones, sí escalan) — replica
 * la misma mezcla que la cadena de `computeLayout`, no una sola constante. */
const UNIFIED_VALUE_TO_FOOTER_FIXED =
  LABEL_HEIGHT + VALUE_HEIGHT + PILL_HEIGHT + SEPARATOR_HEIGHT
const UNIFIED_VALUE_TO_FOOTER_SCALED =
  GAP_VALUE_SEPARATOR +
  GAP_SEPARATOR_LABEL +
  GAP_LABEL_VALUE +
  GAP_VALUE_PILL +
  GAP_PILL_SEPARATOR

const PALETTES: Record<RateCardTheme, RateCardPalette> = {
  light: {
    bg: '#ffffff',
    ink: '#14161d',
    gray: '#6b7280',
    line: '#e9ebf1',
    soft: '#f6f7fa',
    blue: '#14537d',
    red: '#c1272d',
  },
  dark: {
    bg: '#14161f',
    ink: '#f5f6f9',
    gray: '#9099ad',
    line: '#272b38',
    soft: '#1c1f2a',
    blue: '#14537d',
    red: '#f4696f',
  },
}

const DIMENSIONS: Record<RateCardFormat, RateCardDimensions> = {
  square: { width: 1080, height: 1080, padding: 92, airFactor: 1 },
  story: { width: 1080, height: 1350, padding: 92, airFactor: 1.3 },
}

const RATE_FORMATTER = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const GAP_PERCENT_FORMATTER = new Intl.NumberFormat('es-BO', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/** Valores no numéricos o vacíos (NaN/±Infinity) se tratan como 0. */
export function sanitizeRate(value: number): number {
  return Number.isFinite(value) ? value : 0
}

export function resolveDimensions(format: RateCardFormat): RateCardDimensions {
  return DIMENSIONS[format]
}

export function resolvePalette(theme: RateCardTheme): RateCardPalette {
  return PALETTES[theme]
}

/** `null` cuando `oficial` (sanitizado) es 0 — evita NaN/Infinity. */
export function computeGapPercent(
  oficial: number,
  paralelo: number,
): number | null {
  const o = sanitizeRate(oficial)
  const p = sanitizeRate(paralelo)
  if (o === 0) {
    return null
  }
  return ((p - o) / o) * 100
}

/** "6,96" — 2 decimales, coma es-BO. */
export function formatRateBs(value: number): string {
  return RATE_FORMATTER.format(sanitizeRate(value))
}

/** "7,8%" o "—" (cuando `oficial` es 0). */
export function formatGapPercent(oficial: number, paralelo: number): string {
  const gap = computeGapPercent(oficial, paralelo)
  return gap === null ? '—' : `${GAP_PERCENT_FORMATTER.format(gap)}%`
}

/** "Brecha 7,8%" / "Brecha —" — el texto final de la pill. */
export function formatGapLabel(oficial: number, paralelo: number): string {
  return `Brecha ${formatGapPercent(oficial, paralelo)}`
}

/** "7 sep 2026" — día sin cero a la izquierda, mes abreviado en español. */
export function formatRateCardDate(date: Date): string {
  return format(date, 'd MMM yyyy', { locale: es })
}

/** "7 sep 2026 · 2:30 PM" — la fecha de arriba + la hora de generación, para
 * la esquina del header dibujado (no se usa en "copiar solo el texto",
 * que sigue siendo solo la fecha). */
export function formatRateCardDateTime(date: Date): string {
  return `${formatRateCardDate(date)} · ${format12h(date)}`
}

/** Ancho proporcional del logo: alto fijo `targetHeight`, tope `maxWidth`. */
export function computeLogoDrawWidth(
  naturalWidth: number,
  naturalHeight: number,
  targetHeight = LOGO_HEIGHT,
  maxWidth = LOGO_MAX_WIDTH,
): number {
  if (
    !Number.isFinite(naturalWidth) ||
    !Number.isFinite(naturalHeight) ||
    naturalHeight <= 0
  ) {
    return Math.round(maxWidth / 2)
  }
  return Math.min(
    maxWidth,
    Math.round(targetHeight * (naturalWidth / naturalHeight)),
  )
}

/** Tramo compartido por `computeLayout` y `computeLayoutUnified`: header →
 * título → subtítulo → label+valor del primer (y en modo unificado, único)
 * dólar. Devuelve también el cursor `y` posterior, para que cada caller
 * continúe con su propio tramo (paralelo+pill, o directo a footer). */
function computeHeaderTitleAndFirstValueBlock(dims: RateCardDimensions): {
  headerTop: number
  headerBottom: number
  titleBaseline: number
  titleBottom: number
  subtitleBaseline: number
  subtitleBottom: number
  oficialLabelBaseline: number
  oficialValueBaseline: number
  oficialValueBottom: number
  y: number
} {
  const air = dims.airFactor
  let y = dims.padding

  const headerTop = y
  const headerBottom = headerTop + LOGO_HEIGHT
  y = headerBottom + GAP_HEADER_TITLE * air + 20

  const titleTop = y
  const titleBaseline = titleTop + TITLE_FONT_SIZE * ASCENT_RATIO
  const titleBottom = titleTop + TITLE_HEIGHT
  y = titleBottom + GAP_TITLE_SUBTITLE * air

  const subtitleTop = y
  const subtitleBaseline = subtitleTop + SUBTITLE_FONT_SIZE * ASCENT_RATIO
  const subtitleBottom = subtitleTop + SUBTITLE_HEIGHT
  y = subtitleBottom + GAP_SUBTITLE_LABEL * air

  const oficialLabelTop = y
  const oficialLabelBaseline = oficialLabelTop + LABEL_FONT_SIZE * ASCENT_RATIO
  y = oficialLabelTop + LABEL_HEIGHT + GAP_LABEL_VALUE * air

  const oficialValueTop = y
  const oficialValueBaseline = oficialValueTop + VALUE_FONT_SIZE * ASCENT_RATIO
  const oficialValueBottom = oficialValueTop + VALUE_HEIGHT
  y = oficialValueBottom

  return {
    headerTop,
    headerBottom,
    titleBaseline,
    titleBottom,
    subtitleBaseline,
    subtitleBottom,
    oficialLabelBaseline,
    oficialValueBaseline,
    oficialValueBottom,
    y,
  }
}

/** Y acumuladas desde arriba — depende solo de `format` (vía `dims`), nunca
 * de `theme`: el tema solo cambia colores y agrega la placa del logo en
 * dark, sin desplazar el resto del layout. */
export function computeLayout(dims: RateCardDimensions): RateCardLayout {
  const air = dims.airFactor
  const shared = computeHeaderTitleAndFirstValueBlock(dims)
  let y = shared.y + GAP_VALUE_SEPARATOR * air

  const separator1Y = y
  y = separator1Y + SEPARATOR_HEIGHT + GAP_SEPARATOR_LABEL * air

  const paraleloLabelTop = y
  const paraleloLabelBaseline =
    paraleloLabelTop + LABEL_FONT_SIZE * ASCENT_RATIO
  y = paraleloLabelTop + LABEL_HEIGHT + GAP_LABEL_VALUE * air

  const paraleloValueTop = y
  const paraleloValueBaseline =
    paraleloValueTop + VALUE_FONT_SIZE * ASCENT_RATIO
  const paraleloValueBottom = paraleloValueTop + VALUE_HEIGHT
  y = paraleloValueBottom + GAP_VALUE_PILL * air

  const pillTop = y
  const pillBottom = pillTop + PILL_HEIGHT
  y = pillBottom + GAP_PILL_SEPARATOR * air

  const footerSeparatorY = y
  y = footerSeparatorY + SEPARATOR_HEIGHT + GAP_SEPARATOR_DISCLAIMER * air

  const disclaimerTop = y
  const disclaimerBaseline = disclaimerTop + DISCLAIMER_FONT_SIZE * ASCENT_RATIO

  return {
    width: dims.width,
    height: dims.height,
    padding: dims.padding,
    topBarHeight: TOP_BAR_HEIGHT,
    headerTop: shared.headerTop,
    headerBottom: shared.headerBottom,
    titleBaseline: shared.titleBaseline,
    titleBottom: shared.titleBottom,
    subtitleBaseline: shared.subtitleBaseline,
    subtitleBottom: shared.subtitleBottom,
    oficialLabelBaseline: shared.oficialLabelBaseline,
    oficialValueBaseline: shared.oficialValueBaseline,
    oficialValueBottom: shared.oficialValueBottom,
    separator1Y,
    paraleloLabelBaseline,
    paraleloValueBaseline,
    paraleloValueBottom,
    pillTop,
    pillBottom,
    footerSeparatorY,
    disclaimerBaseline,
  }
}

/** Layout de `mode: 'unified'`: del bloque de valor va directo al footer,
 * sin paralelo ni pill de brecha en el medio. */
export function computeLayoutUnified(
  dims: RateCardDimensions,
): RateCardLayoutUnified {
  const air = dims.airFactor
  const shared = computeHeaderTitleAndFirstValueBlock(dims)
  let y =
    shared.y +
    UNIFIED_VALUE_TO_FOOTER_FIXED +
    UNIFIED_VALUE_TO_FOOTER_SCALED * air

  const footerSeparatorY = y
  y = footerSeparatorY + SEPARATOR_HEIGHT + GAP_SEPARATOR_DISCLAIMER * air

  const disclaimerTop = y
  const disclaimerBaseline = disclaimerTop + DISCLAIMER_FONT_SIZE * ASCENT_RATIO

  return {
    width: dims.width,
    height: dims.height,
    padding: dims.padding,
    topBarHeight: TOP_BAR_HEIGHT,
    headerTop: shared.headerTop,
    headerBottom: shared.headerBottom,
    titleBaseline: shared.titleBaseline,
    titleBottom: shared.titleBottom,
    subtitleBaseline: shared.subtitleBaseline,
    subtitleBottom: shared.subtitleBottom,
    oficialLabelBaseline: shared.oficialLabelBaseline,
    oficialValueBaseline: shared.oficialValueBaseline,
    oficialValueBottom: shared.oficialValueBottom,
    footerSeparatorY,
    disclaimerBaseline,
  }
}

// ─── Dibujo (única parte impura del módulo) ─────────────────────────────────

/** `ctx.roundRect()` nativo recién llegó a Safari 16.4 — un helper con
 * `arcTo` evita que un navegador desactualizado rompa la generación en
 * silencio, y reduce lo que el fake de test necesita implementar. */
function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(radius, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

function loadLogoImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  palette: RateCardPalette,
): void {
  ctx.fillStyle = palette.bg
  ctx.fillRect(0, 0, dims.width, dims.height)
}

function drawTopBar(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  palette: RateCardPalette,
): void {
  ctx.fillStyle = palette.blue
  ctx.fillRect(0, 0, dims.width, TOP_BAR_HEIGHT)
}

function drawLogoPlaceholder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  palette: RateCardPalette,
): void {
  ctx.strokeStyle = palette.line
  ctx.lineWidth = 2
  ctx.setLineDash([8, 6])
  drawRoundedRectPath(
    ctx,
    x,
    y,
    LOGO_PLACEHOLDER_WIDTH,
    LOGO_HEIGHT,
    LOGO_PLACEHOLDER_RADIUS,
  )
  ctx.stroke()
  // El canvas es stateful: sin este reset, los separadores dibujados después
  // heredarían el patrón punteado.
  ctx.setLineDash([])
}

function drawLogoPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  ctx.fillStyle = '#ffffff'
  drawRoundedRectPath(
    ctx,
    x - LOGO_PLATE_GAP,
    y - LOGO_PLATE_GAP,
    w + LOGO_PLATE_GAP * 2,
    h + LOGO_PLATE_GAP * 2,
    LOGO_PLATE_RADIUS,
  )
  ctx.fill()
}

/** Campos de layout usados por `drawHeader`/`drawTitleBlock`/`drawFooter` —
 * comunes a `RateCardLayout` y `RateCardLayoutUnified`, para que esas tres
 * funciones de dibujo sirvan para ambos modos sin duplicarse. */
type RateCardLayoutCommon = Pick<
  RateCardLayout,
  | 'headerTop'
  | 'titleBaseline'
  | 'subtitleBaseline'
  | 'footerSeparatorY'
  | 'disclaimerBaseline'
>

function drawHeader(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  layout: RateCardLayoutCommon,
  palette: RateCardPalette,
  theme: RateCardTheme,
  logo: HTMLImageElement | null,
  today: Date,
): void {
  const logoWidth =
    logo != null
      ? computeLogoDrawWidth(logo.naturalWidth, logo.naturalHeight)
      : LOGO_PLACEHOLDER_WIDTH

  if (theme === 'dark') {
    drawLogoPlate(ctx, dims.padding, layout.headerTop, logoWidth, LOGO_HEIGHT)
  }

  if (logo != null) {
    ctx.drawImage(logo, dims.padding, layout.headerTop, logoWidth, LOGO_HEIGHT)
  } else {
    drawLogoPlaceholder(ctx, dims.padding, layout.headerTop, palette)
  }

  ctx.fillStyle = palette.gray
  ctx.font = `400 ${DATE_FONT_SIZE}px sans-serif`
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(
    formatRateCardDateTime(today),
    dims.width - dims.padding,
    layout.headerTop + LOGO_HEIGHT / 2 + DATE_FONT_SIZE * 0.35,
  )
  ctx.textAlign = 'left'
}

function drawTitleBlock(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  layout: RateCardLayoutCommon,
  palette: RateCardPalette,
): void {
  ctx.fillStyle = palette.ink
  ctx.font = `650 ${TITLE_FONT_SIZE}px sans-serif`
  ctx.fillText('Tipo de cambio', dims.padding, layout.titleBaseline)

  ctx.fillStyle = palette.gray
  ctx.font = `400 ${SUBTITLE_FONT_SIZE}px sans-serif`
  ctx.fillText(
    'Referencia del día · Bolivianos por dólar',
    dims.padding,
    layout.subtitleBaseline,
  )
}

function drawRateBlock(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  palette: RateCardPalette,
  label: string,
  value: number,
  color: string,
  labelBaseline: number,
  valueBaseline: number,
): void {
  ctx.fillStyle = palette.gray
  ctx.font = `600 ${LABEL_FONT_SIZE}px sans-serif`
  ctx.fillText(label, dims.padding, labelBaseline)

  const valueText = formatRateBs(value)
  ctx.fillStyle = color
  ctx.font = `700 ${VALUE_FONT_SIZE}px sans-serif`
  ctx.fillText(valueText, dims.padding, valueBaseline)

  const valueWidth = ctx.measureText(valueText).width
  ctx.fillStyle = palette.gray
  ctx.font = `400 ${VALUE_SUFFIX_FONT_SIZE}px sans-serif`
  ctx.fillText('Bs', dims.padding + valueWidth + 16, valueBaseline)
}

function drawSeparator(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  y: number,
  palette: RateCardPalette,
): void {
  ctx.strokeStyle = palette.line
  ctx.lineWidth = SEPARATOR_HEIGHT
  ctx.beginPath()
  ctx.moveTo(dims.padding, y)
  ctx.lineTo(dims.width - dims.padding, y)
  ctx.stroke()
}

function drawGapPill(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  layout: RateCardLayout,
  palette: RateCardPalette,
  oficial: number,
  paralelo: number,
): void {
  const label = formatGapLabel(oficial, paralelo)
  ctx.font = `600 ${GAP_LABEL_FONT_SIZE}px sans-serif`
  const textWidth = ctx.measureText(label).width
  const pillWidth = textWidth + PILL_PADDING_X * 2
  const pillHeight = layout.pillBottom - layout.pillTop

  ctx.fillStyle = palette.soft
  drawRoundedRectPath(
    ctx,
    dims.padding,
    layout.pillTop,
    pillWidth,
    pillHeight,
    Math.min(PILL_RADIUS, pillHeight / 2),
  )
  ctx.fill()

  ctx.fillStyle = palette.ink
  ctx.textBaseline = 'middle'
  ctx.fillText(
    label,
    dims.padding + PILL_PADDING_X,
    layout.pillTop + pillHeight / 2,
  )
  ctx.textBaseline = 'alphabetic'
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  dims: RateCardDimensions,
  layout: RateCardLayoutCommon,
  palette: RateCardPalette,
  disclaimer: string | undefined,
): void {
  drawSeparator(ctx, dims, layout.footerSeparatorY, palette)

  ctx.fillStyle = palette.gray
  ctx.font = `400 ${DISCLAIMER_FONT_SIZE}px sans-serif`
  ctx.fillText(
    disclaimer ?? DEFAULT_DISCLAIMER,
    dims.padding,
    layout.disclaimerBaseline,
  )
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('No se pudo generar la imagen del tipo de cambio'))
      }
    }, 'image/png')
  })
}

/** Genera un PNG compartible con el tipo de cambio del día. Nunca rechaza
 * por el logo: si no carga, dibuja un placeholder en su lugar. */
export async function buildRateCardPng(opts: RateCardOptions): Promise<Blob> {
  const mode = opts.mode ?? 'both'
  const labels = opts.labels ?? FALLBACK_QUOTE_EXCHANGE_LABELS
  const oficial = sanitizeRate(opts.oficial)
  const paralelo = sanitizeRate(opts.paralelo)
  const dims = resolveDimensions(opts.format)
  const palette = resolvePalette(opts.theme)

  const canvas = document.createElement('canvas')
  canvas.width = dims.width
  canvas.height = dims.height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('No se pudo obtener el contexto 2D del canvas')
  }

  const logo = await loadLogoImage(LOGO_SRC)

  drawBackground(ctx, dims, palette)
  drawTopBar(ctx, dims, palette)

  if (mode === 'unified') {
    const layout = computeLayoutUnified(dims)
    drawHeader(ctx, dims, layout, palette, opts.theme, logo, new Date())
    drawTitleBlock(ctx, dims, layout, palette)
    drawRateBlock(
      ctx,
      dims,
      palette,
      `DÓLAR ${labels.unified.toUpperCase()}`,
      oficial,
      palette.blue,
      layout.oficialLabelBaseline,
      layout.oficialValueBaseline,
    )
    drawFooter(ctx, dims, layout, palette, opts.disclaimer)
  } else {
    const layout = computeLayout(dims)
    drawHeader(ctx, dims, layout, palette, opts.theme, logo, new Date())
    drawTitleBlock(ctx, dims, layout, palette)
    drawRateBlock(
      ctx,
      dims,
      palette,
      `DÓLAR ${labels.official.toUpperCase()}`,
      oficial,
      palette.blue,
      layout.oficialLabelBaseline,
      layout.oficialValueBaseline,
    )
    drawSeparator(ctx, dims, layout.separator1Y, palette)
    drawRateBlock(
      ctx,
      dims,
      palette,
      `DÓLAR ${labels.blue.toUpperCase()}`,
      paralelo,
      palette.red,
      layout.paraleloLabelBaseline,
      layout.paraleloValueBaseline,
    )
    drawGapPill(ctx, dims, layout, palette, oficial, paralelo)
    drawFooter(ctx, dims, layout, palette, opts.disclaimer)
  }

  return canvasToPngBlob(canvas)
}
