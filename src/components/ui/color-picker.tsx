'use client'

import { cn, luma } from '@/lib/utils'

/** Paleta por defecto para etiquetas/colores de dominio. */
export const TAG_PRESET_COLORS = [
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
  '#06b6d4',
  '#64748b',
  '#a16207',
]

/**
 * Banda de luma que garantiza legibilidad cuando el color se usa como TEXTO/
 * borde (no solo como relleno) sobre fondo claro Y sobre fondo oscuro — caso
 * de `LeadOriginBadge`. Rechaza casi-negro (invisible en modo oscuro) y
 * casi-blanco (invisible en modo claro) por igual. No es de uso general: los
 * 6 usos existentes de `ColorPicker` no la necesitan porque ahí el color solo
 * rellena un swatch/chip, nunca es el color del texto.
 */
export function isLegibleOriginColor(hex: string): boolean {
  const l = luma(hex)
  return l >= 0.15 && l <= 0.9
}

/**
 * Selector de color: swatches predefinidos + input `type=color`.
 * `size` controla el tamaño de los swatches (sm = h-5, md = h-6) y `showTitles`
 * el tooltip con el hex; `colors` permite una paleta distinta.
 *
 * `legibilityCheck`/`onRejected` son opt-in (default: sin chequeo, el
 * comportamiento de siempre) — ver `isLegibleOriginColor` para el único caso
 * que hoy los usa.
 */
export function ColorPicker({
  value,
  onChange,
  colors = TAG_PRESET_COLORS,
  size = 'md',
  showTitles = true,
  legibilityCheck,
  onRejected,
}: {
  value: string
  onChange: (c: string) => void
  colors?: readonly string[]
  size?: 'sm' | 'md'
  showTitles?: boolean
  /** Si se da, los swatches que no la cumplen no se ofrecen y el input `type=color` rechaza el valor elegido. */
  legibilityCheck?: (hex: string) => boolean
  /** Se dispara cuando el input `type=color` elige un valor que no pasa `legibilityCheck`. */
  onRejected?: (hex: string) => void
}) {
  const swatch = size === 'sm' ? 'h-5 w-5' : 'h-6 w-6'
  const picker = size === 'sm' ? 'h-5 w-7' : 'h-6 w-8'
  const visibleColors = legibilityCheck
    ? colors.filter((c) => legibilityCheck(c))
    : colors
  return (
    <div className="flex flex-wrap gap-1.5">
      {visibleColors.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={cn(
            swatch,
            'rounded-full border-2 transition-transform hover:scale-110',
          )}
          style={{
            background: c,
            borderColor: value === c ? '#000' : 'transparent',
          }}
          {...(showTitles ? { title: c } : {})}
        />
      ))}
      <input
        type="color"
        value={value}
        onChange={(e) => {
          const next = e.target.value
          if (legibilityCheck && !legibilityCheck(next)) {
            onRejected?.(next)
            return
          }
          onChange(next)
        }}
        className={cn(
          picker,
          'cursor-pointer rounded border border-(--color-line) p-0',
        )}
        {...(showTitles ? { title: 'Color personalizado' } : {})}
      />
    </div>
  )
}
