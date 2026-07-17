'use client'

import { cn } from '@/lib/utils'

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
 * Selector de color: swatches predefinidos + input `type=color`.
 * `size` controla el tamaño de los swatches (sm = h-5, md = h-6) y `showTitles`
 * el tooltip con el hex; `colors` permite una paleta distinta.
 */
export function ColorPicker({
  value,
  onChange,
  colors = TAG_PRESET_COLORS,
  size = 'md',
  showTitles = true,
}: {
  value: string
  onChange: (c: string) => void
  colors?: readonly string[]
  size?: 'sm' | 'md'
  showTitles?: boolean
}) {
  const swatch = size === 'sm' ? 'h-5 w-5' : 'h-6 w-6'
  const picker = size === 'sm' ? 'h-5 w-7' : 'h-6 w-8'
  return (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => (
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
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          picker,
          'cursor-pointer rounded border border-(--color-line) p-0',
        )}
        {...(showTitles ? { title: 'Color personalizado' } : {})}
      />
    </div>
  )
}
