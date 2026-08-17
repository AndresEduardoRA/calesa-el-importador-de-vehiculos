import { Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  LogisticaSubNav,
  OperationsBoard,
  LogisticsVehiclesTable,
  LogisticsViewSwitch,
} from '@/features/logistica/components'
import {
  buildLogisticsFilterGroups,
  LOGISTICS_SORT,
} from '@/features/logistica/lib/logistics-filters'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import { getOperationsBoardData } from '@/features/logistica/queries/operations-board'
import {
  getLogisticsVehiclesList,
  LOGISTICS_LIST_PAGE_SIZE,
} from '@/features/logistica/queries/logistics-vehicles-list'
import { changeVehicleStatePhase } from '@/features/logistica/actions/actions'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Base para el link "Ver todos" de una columna del tablero: TODOS los params
 * del filtro activo (q, dias, embarque, aforo, docs, orden…) menos `page` (es
 * otra paginación) y `fase`/`vista` (`OperationsBoard` agrega su propia fase
 * y fuerza `vista=lista`). Así el destino muestra exactamente el mismo
 * conjunto que la columna, nunca un superconjunto.
 */
function buildVerMasBaseHref(sp: FilterSearchParams): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(sp)) {
    if (value && key !== 'page' && key !== 'fase' && key !== 'vista') {
      params.set(key, value)
    }
  }
  params.set('vista', 'lista')
  return `/logistica?${params.toString()}`
}

export default async function LogisticaPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const vista = sp.vista === 'tablero' ? 'tablero' : 'lista'

  const filterOptions = await getLogisticsFilterOptions()
  const filterGroups = buildLogisticsFilterGroups(filterOptions)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Vehículos en la cadena de importación: lista completa o vista por fase."
      />

      <LogisticaSubNav active="tablero" />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={filterGroups}
        sort={LOGISTICS_SORT}
        toolbarExtra={<LogisticsViewSwitch vista={vista} />}
      >
        {vista === 'tablero' ? (
          <Tablero sp={sp} />
        ) : (
          <Lista sp={sp} page={page} phases={filterOptions.phases} />
        )}
      </FilterShell>
    </section>
  )
}

async function Lista({
  sp,
  page,
  phases,
}: {
  sp: FilterSearchParams
  page: number
  phases: Awaited<ReturnType<typeof getLogisticsFilterOptions>>['phases']
}) {
  const { items, total, hasAnyAccessibleVehicle } =
    await getLogisticsVehiclesList(sp, page)

  if (total === 0) {
    return !hasAnyAccessibleVehicle ? (
      <EmptyState
        icon={<Lock size={32} />}
        title="Sin acceso a la logística"
        description="Todavía no tenés vehículos de logística asignados: solo ves el avance de vehículos vinculados a tus clientes o que registraste vos."
      />
    ) : (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos con este filtro"
        description="Ajustá los filtros, o esperá a que haya movimiento en la cadena logística."
      />
    )
  }

  return (
    <>
      <LogisticsVehiclesTable items={items} phases={phases} />
      <PaginationBar
        page={page}
        pageSize={LOGISTICS_LIST_PAGE_SIZE}
        total={total}
        searchParams={sp}
        basePath="/logistica"
      />
    </>
  )
}

async function Tablero({ sp }: { sp: FilterSearchParams }) {
  const data = await getOperationsBoardData(sp)
  const totalVehicles = Object.values(data.totalByState).reduce(
    (sum, n) => sum + n,
    0,
  )

  if (totalVehicles === 0) {
    return !data.hasAnyAccessibleVehicle ? (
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
  }

  return (
    <OperationsBoard
      states={data.states}
      transitions={data.transitions}
      vehiclesByState={data.vehiclesByState}
      totalByState={data.totalByState}
      blockedReasons={data.blockedReasons}
      canDrag={data.canDrag}
      onChangeState={changeVehicleStatePhase}
      verMasBaseHref={buildVerMasBaseHref(sp)}
    />
  )
}
