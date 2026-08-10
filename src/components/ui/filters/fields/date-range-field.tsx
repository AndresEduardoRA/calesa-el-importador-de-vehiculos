'use client'

import type { DateRangeFilterField } from '@/components/ui/filters/types'

/** Rango de fechas nativo; confirma al elegir (el picker no dispara por tecla). */
export function DateRangeField({
  field,
  from,
  to,
  onCommit,
}: {
  field: DateRangeFilterField
  from: string
  to: string
  onCommit: (entries: { param: string; value: string | null }[]) => void
}) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-2 text-xs text-(--color-ink-faint)">
        <span className="w-10 shrink-0">Desde</span>
        <input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) =>
            onCommit([
              { param: field.fromParam, value: e.target.value || null },
            ])
          }
          className="input py-1.5 text-sm"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-(--color-ink-faint)">
        <span className="w-10 shrink-0">Hasta</span>
        <input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) =>
            onCommit([{ param: field.toParam, value: e.target.value || null }])
          }
          className="input py-1.5 text-sm"
        />
      </label>
    </div>
  )
}
