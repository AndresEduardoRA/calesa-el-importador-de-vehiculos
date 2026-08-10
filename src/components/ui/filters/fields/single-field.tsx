'use client'

import { cn } from '@/lib/utils'
import type { SingleFilterField } from '@/components/ui/filters/types'

/** Selección única. Pulsar la opción activa la desactiva (vuelve a "todos"). */
export function SingleField({
  field,
  value,
  onChange,
}: {
  field: SingleFilterField
  value: string | null
  onChange: (next: string | null) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {field.options.map((o) => {
        const active = value === o.value
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(active ? null : o.value)}
            aria-pressed={active}
            className={cn(
              'badge transition',
              active &&
                'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)',
            )}
          >
            {o.color && (
              <span
                className="h-2 w-2 rounded-full"
                style={{ background: o.color }}
              />
            )}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
