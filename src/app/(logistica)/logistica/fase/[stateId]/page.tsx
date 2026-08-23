import { notFound } from 'next/navigation'
import { Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  LogisticaSubNav,
  LogisticsListClient,
  LogisticsGroupBySwitch,
  FolderGrid,
  LogisticsBreadcrumb,
} from '@/features/logistica/components'
import {
  buildLogisticsFilterGroups,
  buildLogisticsQueryString,
  LOGISTICS_SORT,
  parseLogisticsFilters,
} from '@/features/logistica/lib/logistics-filters'
import {
  getLogisticsDrawerContext,
  type LogisticsDrawerContext,
} from '@/features/logistica/queries/logistics-drawer-context'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import {
  getLogisticsGroupFolders,
  getPhaseFolderMeta,
} from '@/features/logistica/queries/logistics-folders'
import {
  getLogisticsVehiclesList,
  LOGISTICS_LIST_PAGE_SIZE,
} from '@/features/logistica/queries/logistics-vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Nivel 2 del explorador de carpetas: el contenido de UNA fase. Por defecto
 * (`?por=ninguno`, sin agrupar) es la lista paginada directa; con
 * `?por=embarque` o `?por=dui` se ve un nivel más de subcarpetas antes de
 * llegar a la lista (`/logistica/fase/{stateId}/embarque|dui/{id}`).
 *
 * El gate de perspectiva (admin/owner) vive en el layout de `(logistica)` —
 * esta página no lo repite.
 */
export default async function LogisticsPhasePage({
  params,
  searchParams,
}: {
  params: Promise<{ stateId: string }>
  searchParams: Promise<FilterSearchParams>
}) {
  const { stateId } = await params
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)
  const por = sp.por === 'embarque' || sp.por === 'dui' ? sp.por : 'ninguno'

  const phase = await getPhaseFolderMeta(stateId)
  if (!phase) {
    notFound()
  }

  // Todo lo que necesita el drawer operativo (sesión, permisos y tipo de
  // cambio) en una sola llamada — ver `getLogisticsDrawerContext`.
  const drawerContext = await getLogisticsDrawerContext()

  const filterOptions = await getLogisticsFilterOptions()
  const filterGroups = buildLogisticsFilterGroups(filterOptions, {
    hideFaseGroup: true,
  })

  // La fase viene de la RUTA, no del param `?fase=` del filtro: se fuerza acá
  // para que ningún `?fase=` residual de un link viejo la contradiga.
  const scopedSp: FilterSearchParams = { ...sp, fase: stateId }

  return (
    <section className="section space-y-6">
      <LogisticsBreadcrumb
        segments={[
          {
            label: 'Logística',
            href: `/logistica${buildLogisticsQueryString(sp, { vista: 'lista' })}`,
          },
          { label: phase.name, href: null },
        ]}
      />

      <PageHeader title={phase.name} subtitle="Vehículos en esta fase." />

      <LogisticaSubNav active="tablero" />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={filterGroups}
        sort={LOGISTICS_SORT}
        toolbarExtra={<LogisticsGroupBySwitch por={por} />}
      >
        {por === 'ninguno' ? (
          <Lista
            stateId={stateId}
            sp={scopedSp}
            rawSp={sp}
            page={page}
            phases={filterOptions.phases}
            context={drawerContext}
          />
        ) : (
          <Carpetas stateId={stateId} groupBy={por} sp={scopedSp} rawSp={sp} />
        )}
      </FilterShell>
    </section>
  )
}

async function Lista({
  stateId,
  sp,
  rawSp,
  page,
  phases,
  context,
}: {
  stateId: string
  sp: FilterSearchParams
  rawSp: FilterSearchParams
  page: number
  phases: Awaited<ReturnType<typeof getLogisticsFilterOptions>>['phases']
  context: LogisticsDrawerContext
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
      <LogisticsListClient items={items} phases={phases} context={context} />
      <PaginationBar
        page={page}
        pageSize={LOGISTICS_LIST_PAGE_SIZE}
        total={total}
        searchParams={rawSp}
        basePath={`/logistica/fase/${stateId}`}
      />
    </>
  )
}

async function Carpetas({
  stateId,
  groupBy,
  sp,
  rawSp,
}: {
  stateId: string
  groupBy: 'embarque' | 'dui'
  sp: FilterSearchParams
  rawSp: FilterSearchParams
}) {
  const filters = parseLogisticsFilters(sp)
  const folders = await getLogisticsGroupFolders({
    stateId,
    groupBy,
    filters,
    q: sp.q,
  })

  if (folders.length === 0) {
    return (
      <EmptyState
        icon={<Truck size={32} />}
        title="Sin vehículos con este filtro"
        description="Ajustá los filtros, o esperá a que haya movimiento en la cadena logística."
      />
    )
  }

  const segment = groupBy === 'embarque' ? 'embarque' : 'dui'
  const noneParam = groupBy === 'embarque' ? 'embarque' : 'declaracion'

  return (
    <FolderGrid
      items={folders.map((f) => ({
        href:
          f.id != null
            ? `/logistica/fase/${stateId}/${segment}/${f.id}${buildLogisticsQueryString(rawSp)}`
            : `/logistica/fase/${stateId}${buildLogisticsQueryString(rawSp, { [noneParam]: 'none' })}`,
        label: f.label,
        count: f.count,
      }))}
    />
  )
}
