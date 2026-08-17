import { Lock, Truck } from 'lucide-react'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  LogisticaSubNav,
  OperationsBoard,
  LogisticsListClient,
  LogisticsViewSwitch,
  FolderGrid,
} from '@/features/logistica/components'
import {
  buildLogisticsFilterGroups,
  buildLogisticsQueryString,
  LOGISTICS_SORT,
  parseLogisticsFilters,
} from '@/features/logistica/lib/logistics-filters'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import { getOperationsBoardData } from '@/features/logistica/queries/operations-board'
import { getLogisticsPhaseFolders } from '@/features/logistica/queries/logistics-folders'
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

  // Las opciones del panel se LANZAN antes de esperar nada más, y las lecturas
  // de cada rama se lanzan al crear su elemento: si cada rama pidiera lo suyo
  // recién al renderizarse, no arrancaría hasta que el panel estuviera resuelto
  // —React solo renderiza los hijos de un Server Component cuando ese
  // componente ya devolvió—, y sería un viaje de ida y vuelta de más.
  const filterOptionsPromise = getLogisticsFilterOptions()

  // El drawer se abre igual para todos los roles; el botón "Abrir detalle
  // logístico" de su footer, solo bajo perspectiva admin/owner — mismo
  // criterio que la referencia de la ficha de vehículo (Fase 2) y la propia
  // página de detalle logístico (Fase 1), que corta por lo mismo.
  const { role } = await getPerspective()
  const canOpenLogisticsDetail = role === 'admin' || role === 'owner'

  const content =
    vista === 'tablero' ? (
      <Tablero
        dataPromise={getOperationsBoardData(sp)}
        sp={sp}
        canOpenLogisticsDetail={canOpenLogisticsDetail}
      />
    ) : sp.q ? (
      // Buscando: resultados planos, sin carpetas — mismo criterio que un
      // explorador de archivos, y lo que preserva el deep link
      // `/logistica?q=<lote>` que ya usa el dashboard
      // (`admin-alert-display.ts` → `boardHref`).
      <Lista
        dataPromise={getLogisticsVehiclesList(sp, page)}
        optionsPromise={filterOptionsPromise}
        sp={sp}
        page={page}
        canOpenLogisticsDetail={canOpenLogisticsDetail}
      />
    ) : (
      <Carpetas
        dataPromise={getLogisticsPhaseFolders(parseLogisticsFilters(sp), sp.q)}
        sp={sp}
      />
    )

  const filterOptions = await filterOptionsPromise
  const filterGroups = buildLogisticsFilterGroups(filterOptions)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Vehículos en la cadena de importación: carpetas por fase, o vista por tablero."
      />

      <LogisticaSubNav active="tablero" />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={filterGroups}
        sort={LOGISTICS_SORT}
        toolbarExtra={<LogisticsViewSwitch vista={vista} />}
      >
        {content}
      </FilterShell>
    </section>
  )
}

async function Carpetas({
  dataPromise,
  sp,
}: {
  dataPromise: ReturnType<typeof getLogisticsPhaseFolders>
  sp: FilterSearchParams
}) {
  const folders = await dataPromise

  if (folders.every((f) => f.count === 0)) {
    return (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos con este filtro"
        description="Ajustá los filtros, o esperá a que haya movimiento en la cadena logística."
      />
    )
  }

  return (
    <FolderGrid
      items={folders
        .filter((f) => f.count > 0)
        .map((f) => ({
          href: `/logistica/fase/${f.stateId}${buildLogisticsQueryString(sp)}`,
          label: f.name,
          count: f.count,
          color: f.color,
        }))}
    />
  )
}

async function Lista({
  dataPromise,
  optionsPromise,
  sp,
  page,
  canOpenLogisticsDetail,
}: {
  dataPromise: ReturnType<typeof getLogisticsVehiclesList>
  /** Las mismas opciones que ya pidió la página: acá solo se espera el resultado. */
  optionsPromise: ReturnType<typeof getLogisticsFilterOptions>
  sp: FilterSearchParams
  page: number
  canOpenLogisticsDetail: boolean
}) {
  const [{ items, total, hasAnyAccessibleVehicle }, { phases }] =
    await Promise.all([dataPromise, optionsPromise])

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
      <LogisticsListClient
        items={items}
        phases={phases}
        canOpenLogisticsDetail={canOpenLogisticsDetail}
      />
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

async function Tablero({
  dataPromise,
  sp,
  canOpenLogisticsDetail,
}: {
  dataPromise: ReturnType<typeof getOperationsBoardData>
  sp: FilterSearchParams
  canOpenLogisticsDetail: boolean
}) {
  const data = await dataPromise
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
      canOpenLogisticsDetail={canOpenLogisticsDetail}
    />
  )
}
