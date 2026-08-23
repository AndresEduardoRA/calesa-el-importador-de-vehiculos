/**
 * Tono de estado compartido por las primitivas del panel. Es el mismo trío
 * reservado de `--viz-status-*` de `globals.css` (bien / atención / crítico),
 * más `neutral` para lo que no es un juicio.
 *
 * Nunca se usa solo: cada primitiva que lo acepta acompaña el color con icono,
 * etiqueta o cifra en texto. El color es refuerzo, jamás el único portador.
 */
export type VizTone = 'neutral' | 'good' | 'warn' | 'critical'

/** Color de marca (relleno/trazo) del tono. */
export const TONE_COLOR: Record<VizTone, string> = {
  neutral: 'var(--viz-series-1)',
  good: 'var(--viz-status-good)',
  warn: 'var(--viz-status-warn)',
  critical: 'var(--viz-status-critical)',
}

/**
 * Color de TEXTO del tono. `neutral` cae a la tinta normal a propósito: el
 * texto lleva tokens de tinta, no el color de la serie — un número no debería
 * cambiar de color porque cambió la serie a la que pertenece.
 */
export const TONE_TEXT: Record<VizTone, string> = {
  neutral: 'var(--color-ink)',
  good: 'var(--viz-status-good)',
  warn: 'var(--viz-status-warn)',
  critical: 'var(--viz-status-critical)',
}
