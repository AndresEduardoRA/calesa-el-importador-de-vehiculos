'use client'

import { cn } from '@/lib/utils'
import type { BoolFilterField } from '@/components/ui/filters/types'

const CHOICES = ['true', 'false'] as const

/** Sí / No / indiferente. Volver a pulsar la opción activa la desactiva. */
export function BoolField({
  field,
  value,
  onChange,
}: {
  field: BoolFilterField
  value: string | null
  onChange: (next: string | null) => void
}) {
  return (
    <div className="flex gap-1.5">
      {CHOICES.map((choice) => {
        const active = value === choice
        return (
          <button
            key={choice}
            type="button"
            onClick={() => onChange(active ? null : choice)}
            aria-pressed={active}
            className={cn(
              'badge flex-1 justify-center transition',
              active &&
                'border-(--color-copper) bg-(--color-copper-soft) text-(--color-copper-dark)',
            )}
          >
            {choice === 'true' ? field.trueLabel : field.falseLabel}
          </button>
        )
      })}
    </div>
  )
}
