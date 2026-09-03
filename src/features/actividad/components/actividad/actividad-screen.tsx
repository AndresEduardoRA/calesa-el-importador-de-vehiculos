'use client'

import { useState } from 'react'
import { Activity } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import { groupAuditLogsByDay } from '@/features/actividad/lib/group-by-day'
import { SEARCH_CAP } from '@/features/actividad/lib/pagination'
import type {
  AuditLogPageResult,
  AuditLogRow,
} from '@/features/actividad/queries/audit-log'
import { DayGroup } from './day-group'
import { AuditDetailDrawer } from './audit-detail-drawer'

export function ActividadScreen({
  result,
  searchParams,
}: {
  result: AuditLogPageResult
  searchParams: Record<string, string | undefined>
}) {
  const { rows, total, page, pageSize, searching, searchCapped, error } = result
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const selected = rows?.find((r) => r.id === selectedId) ?? null

  if (error) {
    return (
      <EmptyState
        icon={<Activity size={32} />}
        title="Error al cargar"
        description={error.message}
      />
    )
  }

  if (!rows || rows.length === 0) {
    return (
      <EmptyState
        icon={<Activity size={32} />}
        title="Sin registros"
        description={
          searching || searchParams.accion || searchParams.rango
            ? 'No hay registros que coincidan.'
            : 'Aún no hay actividad registrada.'
        }
      />
    )
  }

  const groups = groupAuditLogsByDay<AuditLogRow>(rows)

  return (
    <div className="space-y-4">
      {searching && searchCapped && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando hasta {SEARCH_CAP} resultados. Usa términos más específicos
          para acotar.
        </p>
      )}

      <div className="space-y-4.5">
        {groups.map((group) => (
          <DayGroup
            key={group.key}
            group={group}
            onRowClick={(row) => setSelectedId(row.id)}
          />
        ))}
      </div>

      {!searching && (
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={total}
          searchParams={searchParams}
          basePath="/actividad"
        />
      )}

      <AuditDetailDrawer row={selected} onClose={() => setSelectedId(null)} />
    </div>
  )
}
