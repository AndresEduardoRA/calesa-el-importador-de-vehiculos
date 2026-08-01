import { Ship } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import {
  LogisticaSubNav,
  NewShipmentButton,
  ShipmentsListClient,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getShipmentFormCatalogs,
  getShipmentsListData,
} from '@/features/logistica/queries/shipments'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'

export const dynamic = 'force-dynamic'

export default async function EmbarquesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; open?: string }>
}) {
  const sp = await searchParams
  const permissions = await getLogisticsPermissions()

  const [list, catalogs, boardStates, formCatalogs] = await Promise.all([
    getShipmentsListData({ q: sp.q, status: sp.status }),
    getLogisticsCatalogs(),
    getBoardPhaseStates(),
    // Puertos/navieras del form solo importan si se puede escribir — para un
    // asesor `getShipmentFormCatalogs` igual devolvería datos reales (ports es
    // de lectura abierta), pero el form ni se monta, así que no se desperdicia.
    permissions.canWriteShipments
      ? getShipmentFormCatalogs()
      : Promise.resolve({ ports: [] }),
  ])

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Logística"
        subtitle="Embarques: agrupá vehículos en un contenedor o booking y operá sobre todos a la vez."
        action={
          permissions.canWriteShipments ? (
            <NewShipmentButton
              ports={formCatalogs.ports}
              contactCompanies={catalogs.contactCompanies}
            />
          ) : undefined
        }
      />

      <LogisticaSubNav active="embarques" />

      <FilterBar
        placeholder="Buscar por referencia (booking / BL)…"
        extraFilters={[
          {
            param: 'status',
            label: 'Estado',
            options: [
              { value: 'planned', label: 'Planificado' },
              { value: 'in_transit', label: 'En tránsito' },
              { value: 'arrived', label: 'Arribado' },
              { value: 'closed', label: 'Cerrado' },
            ],
          },
        ]}
      />

      {list.length === 0 ? (
        <EmptyState
          icon={<Ship size={32} />}
          title="Sin embarques"
          description="Ajustá los filtros o creá un nuevo embarque."
        />
      ) : (
        <ShipmentsListClient
          list={list}
          canWriteShipments={permissions.canWriteShipments}
          ports={formCatalogs.ports}
          contactCompanies={catalogs.contactCompanies}
          documentTypes={catalogs.documentTypes}
          expenseCategories={catalogs.expenseCategories}
          boardStates={boardStates}
          initialSelectedId={sp.open}
        />
      )}
    </section>
  )
}
