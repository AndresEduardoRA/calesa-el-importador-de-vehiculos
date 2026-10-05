import { redirect } from 'next/navigation'
import { BackLink } from '@/components/ui/back-link'
import { getFlowTransportOptions } from '@/features/configuracion/queries/flow-transport'
import { ShipmentGroupDetailClient } from '@/features/logistica/components/shipment-group'
import { cleanReference } from '@/features/logistica/lib/shipment-groups'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getActiveVehicleStates,
  getShipmentGroupDetail,
  getVehicleTransitionsFrom,
} from '@/features/logistica/queries/shipment-groups'
import { getShipmentGroupReadiness } from '@/features/logistica/queries/shipment-group-readiness'
import { getShipmentVehiclesCustomsSummary } from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { getBoardPhaseStates } from '@/features/logistica/queries/board-states'
import { getLogisticsReadsAll } from '@/features/logistica/lib/vehicle-scope'

export const dynamic = 'force-dynamic'

/**
 * La página de un embarque: el grupo de vehículos USA con la misma referencia de embarque
 * (`vehicle_transport.booking_reference`). La referencia va como parámetro (`?ref=`), no como
 * segmento: un BL puede llevar `/`. Si quien mira no ve ningún vehículo con esa referencia (no
 * existe, o salieron todos), vuelve a la hoja.
 *
 * El gate no se repite: `(logistica)/layout.tsx` ya cubre el route group. El recorte por vehículo
 * lo hace la RLS de `vehicle_transport`.
 */
export default async function EmbarqueGrupoPage({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>
}) {
  const { ref } = await searchParams
  const reference = cleanReference(ref)
  if (!reference) {
    redirect('/logistica/embarques')
  }

  const [permissions, readsAll] = await Promise.all([
    getLogisticsPermissions(),
    getLogisticsReadsAll(),
  ])
  const [detail, catalogs, boardStates, activeStates, offer] =
    await Promise.all([
      getShipmentGroupDetail(reference),
      getLogisticsCatalogs(),
      getBoardPhaseStates(),
      getActiveVehicleStates(),
      // La oferta exige logistics.transport.write: sin ella no hay modal que la use.
      permissions.canWriteTransport
        ? getFlowTransportOptions('usa')
        : Promise.resolve(null),
    ])
  if (!detail) {
    redirect('/logistica/embarques')
  }

  // Acotadas a los vehículos de este embarque, que ya es un conjunto chico y cerrado.
  const vehicleIds = detail.vehicles.map((v) => v.vehicleId)
  const fromStates = [
    ...new Set(
      detail.vehicles.flatMap((v) =>
        v.currentStateId ? [v.currentStateId] : [],
      ),
    ),
  ]
  const [readiness, customsSummary, transitions] = await Promise.all([
    getShipmentGroupReadiness(
      detail.reference,
      detail.vehicles.map((v) => ({
        vehicleId: v.vehicleId,
        currentStateId: v.currentStateId,
      })),
      boardStates,
    ),
    getShipmentVehiclesCustomsSummary(vehicleIds),
    getVehicleTransitionsFrom(fromStates),
  ])

  return (
    <section className="section mx-auto w-full space-y-5">
      <BackLink href="/logistica/embarques" label="Embarques" />

      <div>
        <p className="m-0 text-[11px] font-semibold tracking-[0.1em] text-(--color-ink-faint) uppercase">
          Embarque
        </p>
        <h1 className="tabular mt-1 text-3xl leading-none font-bold">
          {detail.reference}
        </h1>
        <p className="mt-3 max-w-2xl text-sm text-(--color-ink-soft)">
          Los vehículos que comparten esta referencia (booking / BL). Naviera,
          puertos y fechas son los del transporte de cada uno.
        </p>
      </div>

      <ShipmentGroupDetailClient
        detail={detail}
        readiness={readiness}
        customsSummary={customsSummary}
        canWriteTransport={permissions.canWriteTransport}
        canWriteExpenses={permissions.canWriteExpenses}
        canWriteDocuments={permissions.canWriteDocuments}
        offer={offer}
        contactCompanies={catalogs.contactCompanies}
        documentTypes={catalogs.documentTypes}
        expenseCategories={catalogs.expenseCategories}
        boardStates={boardStates}
        activeStates={activeStates}
        transitions={transitions}
        scopedSearch={!readsAll}
      />
    </section>
  )
}
