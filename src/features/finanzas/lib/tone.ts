/**
 * Los cuatro tonos de la pantalla, resueltos a clases de token.
 *
 * **Texto y relleno salen de tokens distintos a propósito**, que es la regla
 * de .claude/rules/ui.md: un hue del tema como color de TEXTO va con su `-ink` (los
 * `-ink` conmutan con el tema; los hues base, como texto sobre fondo oscuro,
 * se caen por debajo de 4.5:1), y el hue base manda en rellenos, puntos de
 * color y bordes decorativos. Por eso `TONE_TEXT` y `TONE_FILL` no son el
 * mismo mapa con otro prefijo.
 */
export type Tone = 'neutral' | 'pine' | 'copper' | 'amber' | 'rust'

export const TONE_TEXT: Record<Tone, string> = {
  neutral: 'text-(--color-ink)',
  pine: 'text-(--color-pine-ink)',
  copper: 'text-(--color-copper-ink)',
  amber: 'text-(--color-amber-ink)',
  rust: 'text-(--color-rust-ink)',
}

export const TONE_FILL: Record<Tone, string> = {
  neutral: 'bg-(--color-ink-faint)',
  pine: 'bg-(--color-pine)',
  copper: 'bg-(--color-copper)',
  amber: 'bg-(--color-amber)',
  rust: 'bg-(--color-rust)',
}

/**
 * Tono de un monto derivado (desviación, margen): verde si dejó plata, rojo si
 * no, apagado cuando no se puede calcular. Misma convención que `tone()` en
 * `owner-margin-columns.tsx` y `margin-card.tsx`.
 */
export function amountTone(value: number | null | undefined): Tone {
  if (value == null) {
    return 'neutral'
  }
  return value >= 0 ? 'pine' : 'rust'
}

/**
 * Ancho de una barra como porcentaje del máximo de su serie.
 *
 * El piso de 3% no es cosmético: sin él, un valor chico pero **no cero**
 * dibuja una barra invisible y se lee igual que un cero. El cero de verdad se
 * queda en 0.
 */
export function barWidth(value: number, max: number): string {
  if (max <= 0 || value <= 0) {
    return '0%'
  }
  return `${Math.max((value / max) * 100, 3)}%`
}
