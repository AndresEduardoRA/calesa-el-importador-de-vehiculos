import type { FollowUpStatus } from '@/types/database'

export interface EventStatusTreatment {
  label: string
  bg: string
  fg: string
  dot: string
  /**
   * Opacidad del punto/cuadrado de color (punto del chip de Mes, puntos de
   * Mes en mobile, leyenda). Pendiente y cancelado comparten el mismo `dot`
   * (`--color-ink-faint`) porque ninguno de los dos lleva un color propio —
   * pero el punto es la única señal de estado en mobile (sin tachado, sin
   * título), así que cancelado se atenúa un poco más para que los dos no
   * sean el mismo punto gris a simple vista.
   */
  dotOpacity: number
}

/**
 * Tratamiento visual único por estado — mapa puro, sin React, para que lo
 * consuman por igual los chips de Mes/Semana, los puntos de Mes en mobile,
 * el badge del drawer y la leyenda, sin que cada uno tenga su propia copia.
 *
 * `pending` (default) va sin color forzado — .claude/rules/ui.md: "el estado por
 * defecto va sin color". `completed` es el único con color positivo (pine).
 * `cancelled` NO es rojo: una cancelación es una decisión normal, no un
 * error/alerta — va atenuado (mismos tokens que `pending`, con el texto más
 * apagado) y tachado, nunca con `--color-rust`.
 */
export const EVENT_STATUS_TREATMENT: Record<
  FollowUpStatus,
  EventStatusTreatment
> = {
  pending: {
    label: 'Pendiente',
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-soft)',
    dot: 'var(--color-ink-faint)',
    dotOpacity: 1,
  },
  completed: {
    label: 'Completado',
    bg: 'var(--color-pine-soft)',
    fg: 'var(--color-pine-ink)',
    dot: 'var(--color-pine)',
    dotOpacity: 1,
  },
  cancelled: {
    label: 'Cancelado',
    bg: 'var(--color-surface-3)',
    fg: 'var(--color-ink-faint)',
    dot: 'var(--color-ink-faint)',
    dotOpacity: 0.5,
  },
}

/** Orden canónico para la leyenda — explícito, no el orden de iteración de
 *  las claves de `EVENT_STATUS_TREATMENT`. */
export const EVENT_STATUS_ORDER: FollowUpStatus[] = [
  'pending',
  'completed',
  'cancelled',
]

/**
 * Opacidad de un chip de Mes en un día de arrastre (`dim=true`, mes anterior
 * o siguiente). Un evento cancelado ya llega atenuado por sus propios
 * tokens (`fg`/`bg` apagados + tachado) — sumarle la atenuación del
 * arrastre encima lo deja ilegible, así que no se combinan.
 */
export function eventChipDimOpacity(
  status: FollowUpStatus,
  dim: boolean,
): number {
  if (!dim) {
    return 1
  }
  return status === 'cancelled' ? 1 : 0.6
}
