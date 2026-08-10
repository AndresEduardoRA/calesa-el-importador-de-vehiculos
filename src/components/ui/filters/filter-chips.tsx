'use client'

import { X } from 'lucide-react'
import { contrastText } from '@/lib/utils'
import type { ActiveFilterChip } from '@/components/ui/filters/types'

/** Fila de filtros activos: siempre visible, aunque el panel esté cerrado. */
export function FilterChips({
  chips,
  onRemove,
  onClearAll,
}: {
  chips: ActiveFilterChip[]
  onRemove: (chip: ActiveFilterChip) => void
  onClearAll: () => void
}) {
  if (chips.length === 0) {
    return null
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="badge border-transparent pl-2.5 pr-1.5"
          style={
            chip.color
              ? { background: chip.color, color: contrastText(chip.color) }
              : {
                  background: 'var(--color-copper-soft)',
                  color: 'var(--color-copper-dark)',
                }
          }
        >
          <span className="max-w-[16rem] truncate">{chip.label}</span>
          <button
            type="button"
            onClick={() => onRemove(chip)}
            aria-label={`Quitar filtro ${chip.label}`}
            className="ml-0.5 rounded-full p-0.5 hover:bg-black/10"
          >
            <X size={11} />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={onClearAll}
        className="px-1.5 text-xs font-medium text-(--color-ink-faint) underline-offset-2 hover:text-(--color-copper) hover:underline"
      >
        Limpiar todo
      </button>
    </div>
  )
}
