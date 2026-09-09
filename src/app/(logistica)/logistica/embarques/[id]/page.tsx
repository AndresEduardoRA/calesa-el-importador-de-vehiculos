import { notFound } from 'next/navigation'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { fmtDate } from '@/lib/dates'
import {
  ShipmentDetailClient,
  ShipmentStepper,
} from '@/features/logistica/components/shipment-page'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getShipmentDetail,
  getShipmentFormCatalogs,
} from '@/features/logistica/queries/shipments'
import { getShipmentVehiclesReadiness } from '@/features/logistica/queries/shipment-vehicle-readiness'
import { getShipmentVehiclesCustomsSummary } from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'
import { deriveShipmentSteps } from '@/features/logistica/lib/shipment-journey'
import {
  SHIPMENT_STATUS_LABEL,
  shipmentStatusBadgeClass,
} from '@/features/logistica/lib/shipment-status'

export const dynamic = 'force-dynamic'

/**
 * El embarque como **página** (§B.5), no como drawer. Lo que gana con el
 * cambio no es solo la URL: el detalle se resuelve en el servidor en vez de
 * pedirse desde el browser al abrir, y las tres operaciones masivas quedan
 * sobre una tabla con selección en vez de dentro de una pestaña.
 *
 * El gate NO se repite acá: `(logistica)/layout.tsx` ya hace `notFound()` para
 * cualquier perspectiva que no sea admin/owner, y cubre todo el route group.
 *
 * El recorte por asesor tampoco se replica: la RLS de `shipments` decide qué
 * embarques se ven y la de `shipment_vehicles`
 * (`can_access_vehicle_logistics`) qué filas trae `getShipmentDetail`. Un
 * vehículo que el caller no puede ver no llega a la tabla, así que tampoco
 * puede seleccionarse ni entrar en el lote (§E.3).
 */
export default async function EmbarqueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const permissions = await getLogisticsPermissions()

  const [shipment, catalogs, boardStates, formCatalogs] = await Promise.all([
    getShipmentDetail(id),
    getLogisticsCatalogs(),
    getBoardPhaseStates(),
    permissions.canWriteShipments
      ? getShipmentFormCatalogs()
      : Promise.resolve({ ports: [] }),
  ])
  if (!shipment) {
    notFound()
  }

  // Dependen del detalle (necesitan sus vehículos y su referencia), así que no
  // pueden ir en el `Promise.all` de arriba. Sus `.in()` van acotados a los
  // vehículos de este embarque, que ya es un conjunto chico y cerrado.
  const [readiness, customsSummary] = await Promise.all([
    getShipmentVehiclesReadiness(
      shipment.id,
      shipment.reference,
      shipment.vehicles.map((v) => ({
        vehicleId: v.vehicleId,
        currentStateId: v.currentStateId,
      })),
      boardStates,
    ),
    getShipmentVehiclesCustomsSummary(
      shipment.vehicles.map((v) => v.vehicleId),
    ),
  ])

  const route = [shipment.originPortName, shipment.destinationPortName]
    .filter((p) => p != null)
    .join(' → ')
  const subtitle = [
    shipment.carrierName,
    route || null,
    shipment.eta ? `ETA ${fmtDate(shipment.eta)}` : null,
  ]
    .filter((p) => p != null && p !== '')
    .join(' · ')

  const steps = deriveShipmentSteps({
    status: shipment.status,
    createdAt: shipment.createdAt,
    departureAt: shipment.departureAt,
    arrivedAt: shipment.arrivedAt,
  })

  return (
    <section className="section mx-auto w-full max-w-295 space-y-5">
      <MarkVisited kind="shipment" id={shipment.id} />
      <BackLink href="/logistica/embarques" label="Embarques" />

      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-3xl leading-none font-bold">
            {shipment.reference ?? 'Embarque sin referencia'}
          </h1>
          <span className={shipmentStatusBadgeClass(shipment.status)}>
            {SHIPMENT_STATUS_LABEL[shipment.status]}
          </span>
        </div>
        {subtitle && (
          <p className="mt-3 max-w-2xl text-sm text-(--color-ink-soft)">
            {subtitle}
          </p>
        )}
      </div>

      <div className="card px-4 py-4 sm:px-5">
        <ShipmentStepper steps={steps} />
      </div>

      <ShipmentDetailClient
        shipment={shipment}
        readiness={readiness}
        customsSummary={customsSummary}
        canWriteShipments={permissions.canWriteShipments}
        ports={formCatalogs.ports}
        contactCompanies={catalogs.contactCompanies}
        documentTypes={catalogs.documentTypes}
        expenseCategories={catalogs.expenseCategories}
        boardStates={boardStates}
      />
    </section>
  )
}
