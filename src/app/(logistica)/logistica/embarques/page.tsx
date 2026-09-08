import { permanentRedirect } from 'next/navigation'
import { Ship } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import {
  NewShipmentButton,
  ShipmentsListClient,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getShipmentFormCatalogs,
  getShipmentsListData,
} from '@/features/logistica/queries/shipments'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'

export const dynamic = 'force-dynamic'

/**
 * La lista **se conserva** (Decisión 4 del rediseño): el prototipo no la
 * dibuja, pero la nav le pone badge y el estado actual muestra 7 tarjetas —
 * era un hueco del prototipo, no una decisión de retirarla. Lo que cambió en
 * G7 es que la tarjeta **navega** a `/logistica/embarques/<id>` en vez de
 * abrir un drawer.
 *
 * Por eso esta página ya no carga `getBoardPhaseStates()`: existía solo para
 * alimentar el selector de fase del modal de lote, que ahora vive en la
 * página del embarque.
 */
export default async function EmbarquesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; open?: string }>
}) {
  const sp = await searchParams

  // Redirect 308 del deep link viejo. `?open=<id>` lo emitían cuatro
  // productores (el inicio de admin, `DeadlinesCard`, `Pertenece a` de la
  // ficha del vehículo y la Bandeja del día); los cuatro apuntan ya a la
  // página, pero el param sigue vivo en notificaciones ya mandadas, pestañas
  // abiertas y marcadores. Se compara contra el param CRUDO y antes de
  // renderizar nada, igual que `redirectedChainHref` en `logistica/page.tsx`.
  if (sp.open) {
    permanentRedirect(`/logistica/embarques/${sp.open}`)
  }

  const permissions = await getLogisticsPermissions()

  const [list, catalogs, formCatalogs] = await Promise.all([
    getShipmentsListData({ q: sp.q, status: sp.status }),
    getLogisticsCatalogs(),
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
        <ShipmentsListClient list={list} />
      )}
    </section>
  )
}
