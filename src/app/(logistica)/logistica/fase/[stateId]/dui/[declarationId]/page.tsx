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
  getDeclarationFolderMeta,
  getPhaseFolderMeta,
} from '@/features/logistica/queries/logistics-folders'
import {
  getLogisticsVehiclesList,
  LOGISTICS_LIST_PAGE_SIZE,
} from '@/features/logistica/queries/logistics-vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/**
 * Hoja de nivel 3: vehículos de UNA declaración aduanera dentro de UNA fase.
 * Espejo exacto de la hoja de embarque, sobre `declaracion` en vez de
 * `embarque`. El gate de perspectiva vive en el layout de `(logistica)`.
 */
export default async function LogisticsPhaseDeclarationPage({
  params,
  searchParams,
}: {
  params: Promise<{ stateId: string; declarationId: string }>
  searchParams: Promise<FilterSearchParams>
}) {
  const { stateId, declarationId } = await params
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const [phase, declaration] = await Promise.all([
    getPhaseFolderMeta(stateId),
    getDeclarationFolderMeta(declarationId),
  ])
  if (!phase || !declaration) {
    notFound()
  }

  // Todo lo que necesita el drawer operativo (sesión, permisos y tipo de
  // cambio) en una sola llamada — ver `getLogisticsDrawerContext`.
  const drawerContext = await getLogisticsDrawerContext()

  const filterOptions = await getLogisticsFilterOptions()
  const filterGroups = buildLogisticsFilterGroups(filterOptions, {
    hideFaseGroup: true,
  })

  const scopedSp: FilterSearchParams = {
    ...sp,
    fase: stateId,
    declaracion: declarationId,
  }

  const { items, total, hasAnyAccessibleVehicle } =
    await getLogisticsVehiclesList(scopedSp, page)

  const declarationLabel = declaration.duiNumber ?? 'Sin número de DUI'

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
            href: `/logistica/fase/${stateId}${buildLogisticsQueryString(sp, { por: 'dui' })}`,
          },
          { label: declarationLabel, href: null },
        ]}
      />

      <PageHeader
        title={declarationLabel}
        subtitle={`Vehículos de esta declaración en fase "${phase.name}".`}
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
              basePath={`/logistica/fase/${stateId}/dui/${declarationId}`}
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
