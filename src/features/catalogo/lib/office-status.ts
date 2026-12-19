import type { OfficeStatus } from '@/features/catalogo/types'

export const OFFICE_STATUS_LABEL: Record<OfficeStatus, string> = {
  available: 'Disponible',
  reserved: 'Reservado',
  sold: 'Vendido',
  withdrawn: 'Retirado',
}

/**
 * Píldora superpuesta a la portada (grid del catálogo): necesita fondo
 * semitransparente porque atrás hay una foto arbitraria, no `--color-surface`
 * — mismo motivo que `onImage` en `components/ui/visited.tsx`. Antes usaba
 * colores de Tailwind literales (`emerald-500`, `amber-500`); acá van los
 * pares `-soft`/`-ink` del tema para que conmuten con `.dark` como exige la
 * regla `-ink` de `.claude/rules/ui.md`.
 */
export const OFFICE_STATUS_OVERLAY_CLASS: Record<OfficeStatus, string> = {
  available: 'bg-(--color-ink-faint)/15 text-(--color-ink-faint)',
  reserved: 'bg-(--color-copper-soft) text-(--color-copper-ink)',
  sold: 'bg-(--color-pine-soft) text-(--color-pine-ink)',
  withdrawn: 'bg-(--color-rust-soft) text-(--color-rust-ink)',
}

/**
 * Chip de estado en la cabecera de la ficha completa (sobre `.card`, no
 * sobre una foto — mismo contexto que el badge de `Lote {lot}` de USA).
 * `available` es el estado por defecto y va sin variante, igual que ese
 * badge de lote.
 */
export const OFFICE_STATUS_BADGE_CLASS: Record<OfficeStatus, string> = {
  available: 'badge',
  reserved: 'badge badge-copper',
  sold: 'badge badge-pine',
  withdrawn: 'badge badge-rust',
}
