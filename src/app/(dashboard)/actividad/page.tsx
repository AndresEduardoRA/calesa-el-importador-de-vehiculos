import { PageHeader } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { requireRole } from '@/features/auth/lib/auth'
import { getAuditLogPage } from '@/features/actividad/queries/audit-log'
import { ACTION_LABEL } from '@/features/actividad/lib/action-labels'
import {
  ActividadScreen,
  RangoSelect,
} from '@/features/actividad/components/actividad'
import { Constants } from '@/types/database'

export const dynamic = 'force-dynamic'

const ACCION_OPTIONS = Constants.public.Enums.log_action.map((a) => ({
  value: a,
  label: ACTION_LABEL[a],
}))

export default async function ActividadPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    accion?: string
    rango?: string
    page?: string
  }>
}) {
  await requireRole('owner', 'admin')
  const sp = await searchParams
  const result = await getAuditLogPage(sp)

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Actividad"
        subtitle="Qué cambió, quién lo hizo y sobre qué registro."
        action={<RangoSelect />}
      />

      <FilterBar
        placeholder="Buscar por actor, tabla o ID…"
        extraFilters={[
          { param: 'accion', label: 'Acción', options: ACCION_OPTIONS },
        ]}
      />

      <ActividadScreen result={result} searchParams={sp} />
    </div>
  )
}
