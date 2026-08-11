import Link from 'next/link'
import { Car, Plus } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import { VehiclesListClient } from '@/features/vehiculos/components/vehicle-list'
import { buildVehicleFilterGroups } from '@/features/vehiculos/lib/vehicles-filters'
import { getVehicleFilterOptions } from '@/features/vehiculos/queries/vehicle-filter-options'
import {
  getVehiclesListData,
  VEHICLES_LIST_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicles-list'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const profile = await requireProfile()
  const { role } = await getPerspective()

  const [
    {
      list,
      total,
      stateMap,
      resSummary,
      quotesByVehicle,
      creatorsByVehicle,
      advisor,
      exchangeMode,
    },
    filterOptions,
  ] = await Promise.all([
    getVehiclesListData({ searchParams: sp, page }),
    getVehicleFilterOptions(),
  ])

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Vehículos"
        subtitle="Administra el inventario de vehículos, su disponibilidad y estado."
      />

      <FilterShell
        storageKey="vehiculos"
        searchPlaceholder="Buscar por nombre, lote…"
        groups={buildVehicleFilterGroups(filterOptions)}
      >
        {list.length === 0 ? (
          <EmptyState
            icon={<Car size={32} />}
            title="No hay vehículos"
            description="Ajusta los filtros o registra un nuevo vehículo."
            action={
              <Link href="/vehiculos/nuevo" className="btn btn-primary">
                <Plus size={16} /> Registrar vehículo
              </Link>
            }
          />
        ) : (
          <>
            <VehiclesListClient
              list={list}
              stateMap={stateMap}
              resSummary={resSummary}
              quotesByVehicle={quotesByVehicle}
              creatorsByVehicle={creatorsByVehicle}
              advisor={advisor ?? undefined}
              exchangeMode={exchangeMode}
              currentUserId={profile.id}
              currentUserRole={role}
            />
            <PaginationBar
              page={page}
              pageSize={VEHICLES_LIST_PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/vehiculos"
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
