'use client'

import { DateTimePicker } from '@/components/ui/date-time-picker'
import { dateParamToDate, dateToParam } from '@/lib/filter-params'
import type { DateRangeFilterField } from '@/components/ui/filters/types'

/**
 * Rango de fechas con el `DateTimePicker` del proyecto en ambos extremos
 * (`mode="date"`: el filtro es por día, la hora la pone la query — inicio del
 * día en "desde", fin del día en "hasta").
 */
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
      <div className="flex items-center gap-2">
        <span className="w-10 shrink-0 text-xs text-(--color-ink-faint)">
          Desde
        </span>
        <div className="min-w-0 flex-1">
          <DateTimePicker
            mode="date"
            placeholder="Cualquiera"
            value={dateParamToDate(from)}
            onChange={(d) =>
              onCommit([{ param: field.fromParam, value: dateToParam(d) }])
            }
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="w-10 shrink-0 text-xs text-(--color-ink-faint)">
          Hasta
        </span>
        <div className="min-w-0 flex-1">
          <DateTimePicker
            mode="date"
            placeholder="Cualquiera"
            value={dateParamToDate(to)}
            onChange={(d) =>
              onCommit([{ param: field.toParam, value: dateToParam(d) }])
            }
          />
        </div>
      </div>
    </div>
  )
}
