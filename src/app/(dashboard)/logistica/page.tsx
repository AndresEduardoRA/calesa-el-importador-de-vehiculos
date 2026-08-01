import { Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import {
  LogisticaSubNav,
  OperationsBoard,
} from '@/features/logistica/components'
import { getOperationsBoardData } from '@/features/logistica/queries/operations-board'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'

export const dynamic = 'force-dynamic'

export default async function LogisticaPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; dias?: string }>
}) {
  const sp = await searchParams
  const data = await getOperationsBoardData({ q: sp.q, minDays: sp.dias })

  const totalVehicles = Object.values(data.vehiclesByState).reduce(
    (sum, list) => sum + list.length,
    0,
  )

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Vehículos agrupados por fase de importación: detectá qué está trabado."
      />

      <LogisticaSubNav active="tablero" />

      <FilterBar
        placeholder="Buscar por lote, nombre o VIN…"
        extraFilters={[
          {
            param: 'dias',
            label: 'Antigüedad en el estado',
            options: [
              { value: '7', label: '7+ días' },
              { value: '15', label: '15+ días' },
              { value: '30', label: '30+ días' },
            ],
          },
        ]}
      />

      {totalVehicles === 0 ? (
        !data.hasAnyAccessibleVehicle ? (
          <EmptyState
            icon={<Lock size={32} />}
            title="Sin acceso a la logística"
            description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
          />
        ) : (
          <EmptyState
            icon={<Truck size={32} />}
            title="Sin vehículos en esta fase"
            description="Ajustá los filtros, o esperá a que haya movimiento en la cadena logística."
          />
        )
      ) : (
        <OperationsBoard
          states={data.states}
          transitions={data.transitions}
          vehiclesByState={data.vehiclesByState}
          blockedReasons={data.blockedReasons}
          canDrag={data.canDrag}
          onChangeState={changeVehicleStatePhase}
        />
      )}
    </section>
  )
}
