import { notFound } from 'next/navigation'
import { Lock, Truck } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  LogisticaSubNav,
  LogisticsListClient,
  LogisticsBreadcrumb,
} from '@/features/logistica/components'
import {
  buildLogisticsFilterGroups,
  buildLogisticsQueryString,
  LOGISTICS_SORT,
} from '@/features/logistica/lib/logistics-filters'
import { getLogisticsDrawerContext } from '@/features/logistica/queries/logistics-drawer-context'
import { getLogisticsFilterOptions } from '@/features/logistica/queries/logistics-filter-options'
import {
  getPhaseFolderMeta,
  getShipmentFolderMeta,
} from '@/features/logistica/queries/logistics-folders'
import {
  getLogisticsVehiclesList,
  LOGISTICS_LIST_PAGE_SIZE,
} from '@/features/logistica/queries/logistics-vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Hoja de nivel 3: vehículos de UN embarque dentro de UNA fase. Siempre lista
 * paginada — no hay un nivel 4. El gate de perspectiva vive en el layout de
 * `(logistica)`.
 */
export default async function LogisticsPhaseShipmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ stateId: string; shipmentId: string }>
  searchParams: Promise<FilterSearchParams>
}) {
  const { stateId, shipmentId } = await params
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [phase, shipment] = await Promise.all([
    getPhaseFolderMeta(stateId),
    getShipmentFolderMeta(shipmentId),
  ])
  if (!phase || !shipment) {
    notFound()
  }

  // Todo lo que necesita el drawer operativo (sesión, permisos y tipo de
  // cambio) en una sola llamada — ver `getLogisticsDrawerContext`.
  const drawerContext = await getLogisticsDrawerContext()

  const filterOptions = await getLogisticsFilterOptions()
  const filterGroups = buildLogisticsFilterGroups(filterOptions, {
    hideFaseGroup: true,
    hideEmbarqueGroup: true,
  })

  const scopedSp: FilterSearchParams = {
    ...sp,
    fase: stateId,
    embarque: shipmentId,
  }

  const { items, total, hasAnyAccessibleVehicle } =
    await getLogisticsVehiclesList(scopedSp, page)

  const shipmentLabel = shipment.reference ?? 'Sin referencia'

  return (
    <section className="section space-y-6">
      <LogisticsBreadcrumb
        segments={[
          {
            label: 'Logística',
            href: `/logistica${buildLogisticsQueryString(sp, { vista: 'lista' })}`,
          },
          {
            label: phase.name,
            href: `/logistica/fase/${stateId}${buildLogisticsQueryString(sp, { por: 'embarque' })}`,
          },
          { label: shipmentLabel, href: null },
        ]}
      />

      <PageHeader
        title={shipmentLabel}
        subtitle={`Vehículos de este embarque en fase "${phase.name}".`}
      />

      <LogisticaSubNav active="tablero" />

      <FilterShell
        storageKey="logistica"
        searchPlaceholder="Buscar por lote, nombre o VIN…"
        groups={filterGroups}
        sort={LOGISTICS_SORT}
      >
        {total === 0 ? (
          !hasAnyAccessibleVehicle ? (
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
        ) : (
          <>
            <LogisticsListClient
              items={items}
              phases={filterOptions.phases}
              context={drawerContext}
            />
            <PaginationBar
              page={page}
              pageSize={LOGISTICS_LIST_PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath={`/logistica/fase/${stateId}/embarque/${shipmentId}`}
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
