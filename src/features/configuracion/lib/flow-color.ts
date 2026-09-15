import { contrastText } from '@/lib/utils'

/**
 * Elección de color de una fase, para `flow-inspector.tsx`.
 *
 * No vive en `@/components/ui/color-picker` porque hoy `/configuracion/flujos`
 * es el único consumidor de estos dos chequeos — la misma razón por la que
 * `isLegibleOriginColor` de ese archivo tampoco se aplica a los otros 8 usos de
 * `ColorPicker`. Si otra pantalla necesita lo mismo, se sube de ahí.
 *
 * El color de una fase no es decorativo: `StatePill` (`@/components/ui/ui`) lo
 * usa de FONDO con `contrastText()` eligiendo negro o blanco para el nombre
 * encima, y esa píldora es como el tablero de logística distingue las fases.
 * Dos problemas reales que un `<input type=color>` a mano no evita:
 *
 * 1. **Contraste insuficiente.** `contrastText()` decide negro/blanco con un
 *    umbral de luma perceptual (BT.601), no con la fórmula de contraste WCAG —
 *    sirve para elegir el token `-ink` en el resto de la app, pero un color
 *    justo alrededor de ese umbral puede rendir por debajo de 4.5:1 contra el
 *    negro o blanco que le tocó.
 * 2. **Dos fases contiguas casi iguales.** Nada impide elegir el mismo tono
 *    para una fase y la de al lado; en el tablero, dos píldoras casi
 *    idénticas una junto a la otra son ilegibles aunque cada una, sola, esté
 *    bien.
 */

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

function srgbToLinear(channel: number): number {
  const v = channel / 255
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
}

/**
 * Luminancia relativa WCAG. Distinta de `luma()` de `@/lib/utils` (perceptual
 * BT.601, la que elige los tokens `-ink`): ésta es la que exige la fórmula de
 * razón de contraste.
 */
function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  return (
    0.2126 * srgbToLinear(r) +
    0.7152 * srgbToLinear(g) +
    0.0722 * srgbToLinear(b)
  )
}

/** Razón de contraste WCAG 2.x entre dos hex de 6 dígitos, en [1, 21]. */
export function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA)
  const lb = relativeLuminance(hexB)
  const lighter = Math.max(la, lb)
  const darker = Math.min(la, lb)
  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * ¿Este color rinde como fondo de `StatePill` (texto negro o blanco, el que
 * elige `contrastText`)? 4.5:1 es el umbral WCAG AA de texto normal — el
 * nombre de la fase adentro de la píldora es texto real, no un adorno.
 */
export function hasPillContrast(hex: string): boolean {
  return contrastRatio(hex, contrastText(hex)) >= 4.5
}

/**
 * Distancia perceptual aproximada entre dos colores (fórmula "redmean"),
 * normalizada a [0, 100]. No es CIE ΔE — no hace falta esa precisión para
 * decidir "se ven casi iguales", y redmean ya pesa cada canal según cómo
 * responde el ojo, a diferencia de una distancia euclídea lisa en RGB.
 */
export function colorDistance(hexA: string, hexB: string): number {
  const [r1, g1, b1] = hexToRgb(hexA)
  const [r2, g2, b2] = hexToRgb(hexB)
  const rMean = (r1 + r2) / 2
  const dr = r1 - r2
  const dg = g1 - g2
  const db = b1 - b2
  const dist = Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db,
  )
  // Máximo teórico de la fórmula (negro puro contra blanco puro) ≈ 764.83.
  return (dist / 764.83) * 100
}

/**
 * Umbral de "casi igual" para dos fases contiguas. Calibrado contra
 * `PHASE_PRESET_COLORS` (ver `flow-color.test.ts`): separa tonos del mismo
 * hue (p. ej. dos naranjas, que sí conviene rechazar) de hues realmente
 * distintos (que no).
 */
export const SIMILAR_COLOR_THRESHOLD = 14

export function isTooSimilar(hexA: string, hexB: string): boolean {
  return colorDistance(hexA, hexB) < SIMILAR_COLOR_THRESHOLD
}

/**
 * Paleta propia para fases (no `TAG_PRESET_COLORS`, pensada para chips
 * genéricos de menor tamaño): 10 colores elegidos a mano, cada uno con
 * `hasPillContrast` en verde, y con distancia mutua par a par por encima de
 * `SIMILAR_COLOR_THRESHOLD` — así que arrancar de acá ya evita el problema
 * más común sin que el chequeo dinámico tenga que rechazar nada.
 */
export const PHASE_PRESET_COLORS = [
  '#b91c1c', // rojo
  '#a16207', // dorado
  '#4d7c0f', // oliva
  '#15803d', // verde
  '#0e7490', // cian
  '#1d4ed8', // azul
  '#6d28d9', // violeta
  '#a21caf', // fucsia
  '#475569', // pizarra
  '#78350f', // marrón
] as const

export interface ColorIssue {
  kind: 'contrast' | 'similar'
  message: string
}

/**
 * Los dos chequeos combinados, con el mensaje que va al lado del selector.
 * `neighbors` son las fases contiguas en el orden mostrado (`flowDisplayOrder`
 * de `flow-model.ts`) — típicamente la anterior y la siguiente, nunca las 24.
 */
export function checkPhaseColor(
  hex: string,
  neighbors: readonly { name: string; color: string }[],
): ColorIssue | null {
  if (!hasPillContrast(hex)) {
    return {
      kind: 'contrast',
      message:
        'Este color no se lee bien en la píldora del tablero: el contraste contra el texto es insuficiente.',
    }
  }
  const tooClose = neighbors.find((n) => isTooSimilar(hex, n.color))
  if (tooClose) {
    return {
      kind: 'similar',
      message: `Muy parecido al color de «${tooClose.name}», la fase de al lado: van a verse casi iguales en el tablero.`,
    }
  }
  return null
}
