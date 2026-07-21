import Link from 'next/link'
import { Car, Plus } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { VehiclesListClient } from '@/features/vehiculos/components/vehicle-list'
import {
  getVehiclesListData,
  VEHICLES_LIST_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicles-list'

export const dynamic = 'force-dynamic'

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    estado?: string
    subasta?: string
    page?: string
  }>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const {
    list,
    total,
    states,
    stateMap,
    resSummary,
    quotesByVehicle,
    vFollowUpsByVehicle,
    creatorsByVehicle,
    advisor,
    exchangeMode,
  } = await getVehiclesListData({
    q: sp.q,
    estado: sp.estado,
    subasta: sp.subasta,
    page,
  })

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Vehículos"
        subtitle="Administra el inventario de vehículos, su disponibilidad y estado."
      />

      <FilterBar
        states={states?.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          is_initial: s.is_initial,
          allowed_roles: s.allowed_roles,
        }))}
        placeholder="Buscar por nombre, lote…"
        extraFilters={[
          {
            param: 'subasta',
            label: 'Subasta',
            options: [
              { value: 'activa', label: 'En subasta' },
              { value: 'proxima', label: 'Próxima subasta' },
            ],
          },
        ]}
      />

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
            vFollowUpsByVehicle={vFollowUpsByVehicle}
            creatorsByVehicle={creatorsByVehicle}
            advisor={advisor ?? undefined}
            exchangeMode={exchangeMode}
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
    </section>
  )
}
