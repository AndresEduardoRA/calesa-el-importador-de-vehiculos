'use client'

import { cn } from '@/lib/utils'
import { LEAD_ORIGIN_ICONS } from '@/features/leads/lib/lead-origin-icons'

/**
 * Selector de ícono para un origen de lead: calco de la forma de
 * `ColorPicker` (grid de botones, el activo resaltado). El admin solo puede
 * elegir entre lo que ofrece `LEAD_ORIGIN_ICONS` — no hay forma de subir ni
 * pegar un ícono nuevo.
 */
export function LeadOriginIconPicker({
  value,
  onChange,
}: {
  value: string
  onChange: (name: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {Object.entries(LEAD_ORIGIN_ICONS).map(([name, Icon]) => (
        <button
          key={name}
          type="button"
          onClick={() => onChange(name)}
          title={name}
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-lg border transition-colors',
            value === name
              ? 'border-(--color-copper) bg-(--color-copper) text-white'
              : 'border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) hover:border-(--color-copper)',
          )}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  )
}
