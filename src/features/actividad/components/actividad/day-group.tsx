import { Card } from '@/components/ui/ui'
import type { AuditDayGroup } from '@/features/actividad/lib/group-by-day'
import type { AuditLogRow } from '@/features/actividad/queries/audit-log'
import { AuditRow } from './audit-row'

export function DayGroup({
  group,
  onRowClick,
}: {
  group: AuditDayGroup<AuditLogRow>
  onRowClick: (row: AuditLogRow) => void
}) {
  return (
    <div>
      <div className="flex items-center gap-2.5 px-0.5 pb-2">
        <p className="text-xs font-semibold">{group.label}</p>
        <div className="h-px flex-1 bg-(--color-line)" />
        <p className="font-mono text-[11px] text-(--color-ink-faint)">
          {group.count} {group.count === 1 ? 'movimiento' : 'movimientos'}
        </p>
      </div>
      <Card className="overflow-hidden p-0">
        {group.rows.map((row) => (
          <AuditRow key={row.id} row={row} onClick={() => onRowClick(row)} />
        ))}
      </Card>
    </div>
  )
}
