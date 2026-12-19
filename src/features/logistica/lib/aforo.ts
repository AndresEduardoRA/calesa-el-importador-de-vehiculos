import type { AforoChannel } from '../types'

/**
 * El canal de aforo, en un solo lugar.
 *
 * **Por qué existe este archivo.** El mapa de colores del aforo estaba
 * copiado en cuatro archivos con tres variantes distintas, y las cuatro
 * copias arrastraban el mismo bug: pintaban el TEXTO con el hue base del tema
 * (`--color-pine`, `--color-copper-dark`, `--color-rust`) en vez de con su
 * token `-ink`. Los `-ink` conmutan con el tema y los hues base no, así que
 * en oscuro el texto se caía por debajo de 4.5:1 — la regla está escrita en
 * `.claude/rules/ui.md` y el motivo, medido, en `globals.css:98-107`.
 *
 * **Por qué `badge badge-*` y no un `style` inline.** El aforo son 3 valores
 * + el default (sin aforo), que es justo el alcance que `.claude/rules/ui.md` le da a
 * las clases de badge, y esas clases ya usan los `-ink`. Se renderiza como
 * píldora, que es lo que el prototipo dibuja. Los hex del prototipo caen
 * encima sin tocar nada: `#ecfdf3`/`#027a48` son `--color-pine-soft` y
 * `--color-pine-ink`; `#fef3f2`/`#b42318` son los `rust`.
 *
 * **El ámbar del prototipo no se copia**: el repo no tiene token ámbar y
 * `globals.css:210-211` deja escrito por qué (`#f79009` mide 2.31:1 sobre
 * `--color-surface`, debajo del piso de 3:1 de marca). `Amarillo` va a
 * copper, que además es lo que el código ya hacía. Mismo criterio que fijó
 * G7 en la tarjeta del embarque (retirada en el paso de Embarques).
 */
export const AFORO_LABEL: Record<AforoChannel, string> = {
  green: 'Verde',
  yellow: 'Amarillo',
  red: 'Rojo',
}

export function aforoLabel(channel: AforoChannel | null): string {
  return channel == null ? 'Sin aforo' : AFORO_LABEL[channel]
}

/** La píldora completa. Sin canal, `badge` pelado: el estado por defecto va
 *  sin color (si todo tiene color, el color no dice nada). */
export function aforoBadgeClass(channel: AforoChannel | null): string {
  if (channel === 'green') {
    return 'badge badge-pine'
  }
  if (channel === 'yellow') {
    return 'badge badge-copper'
  }
  if (channel === 'red') {
    return 'badge badge-rust'
  }
  return 'badge'
}

/** Solo el color del texto, para donde el aforo no se dibuja como píldora
 *  (la tabla de vehículos, el resumen del drawer). Siempre `-ink`. */
export function aforoTextClass(channel: AforoChannel | null): string {
  if (channel === 'green') {
    return 'text-(--color-pine-ink)'
  }
  if (channel === 'yellow') {
    return 'text-(--color-copper-ink)'
  }
  if (channel === 'red') {
    return 'text-(--color-rust-ink)'
  }
  return 'text-(--color-ink-faint)'
}

/**
 * El punto de color de la píldora. Va con el hue BASE y no con el `-ink`, y
 * eso no es una excepción a la regla sino la otra mitad: el hue base manda en
 * rellenos, puntos y bordes decorativos; el `-ink` manda en texto. Mismo
 * criterio que `EntityVehicleRow.currentStateColor` (`types.ts:55-56`).
 */
export function aforoDotVar(channel: AforoChannel | null): string {
  if (channel === 'green') {
    return 'var(--color-pine)'
  }
  if (channel === 'yellow') {
    return 'var(--color-copper)'
  }
  if (channel === 'red') {
    return 'var(--color-rust)'
  }
  return 'var(--color-line-strong)'
}
