import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Pencil, Plus } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { Card, PageHeader, BackLink } from '@/components/ui/ui'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import {
  LeadLinker,
  DeleteVehicleButton,
  VehicleInterests,
  VehicleReservations,
  PaymentsPanel,
} from '@/features/vehiculos/components/vehicle-detail'
import {
  VehicleOverviewCard,
  VehicleFollowUpsCard,
  VehicleQuoteHistoryCard,
  VehicleStateHistoryCard,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  addVehicleFollowUp,
  deleteVehicle,
  addVehicleInterest,
  removeVehicleInterest,
  createVehicleReservation,
  confirmVehicleReservation,
  releaseVehicleReservation,
  notifyReservationWin,
  setPaymentRefund,
} from '@/features/vehiculos/actions/actions'
import { getVehicleDetailData } from '@/features/vehiculos/queries/vehicle-detail'

export const dynamic = 'force-dynamic'

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const data = await getVehicleDetailData(id, role)
  if (!data) {
    notFound()
  }

  const {
    vehicle,
    allStates,
    currentState,
    targets,
    leads,
    payments,
    followUps,
    history,
    interests,
    reservations,
    quoteHistory,
    estimate,
    exchangeMode,
    canCreateReservation,
  } = data

  // Build "Nueva cotización" URL prefilling vehicle
  const newQuoteParams = new URLSearchParams({
    vehicle_id: vehicle.id,
    vehicle_name: vehicle.name,
    vehicle_lot: vehicle.lot,
  })
  if (vehicle.image_url) {
    newQuoteParams.set('vehicle_image', vehicle.image_url)
  }
  const newQuoteHref = `/cotizaciones/nuevo?${newQuoteParams.toString()}`

  return (
    <div className="space-y-6">
      <BackLink href="/vehiculos" label="Inventario" />
      <PageHeader
        kicker={`Lote ${vehicle.lot}`}
        title={vehicle.name}
        subtitle={[
          vehicle.year,
          vehicle.color,
          vehicle.transmission,
          vehicle.location,
        ]
          .filter(Boolean)
          .join(' · ')}
        action={
          <div className="flex items-center gap-2">
            <Link href={newQuoteHref} className="btn btn-copper btn-sm">
              <Plus size={14} /> Nueva cotización
            </Link>
            <Link
              href={`/vehiculos/${id}/editar`}
              className="btn btn-ghost btn-sm"
            >
              <Pencil size={14} /> Editar
            </Link>
            {(isOwner ||
              role === 'admin' ||
              profile.id === vehicle.created_by) && (
              <DeleteVehicleButton onDelete={deleteVehicle.bind(null, id)} />
            )}
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Left column */}
        <div className="space-y-6 lg:col-span-2">
          <VehicleOverviewCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
          />

          {vehicle.auction_note && (
            <Card className="p-5">
              <p className="kicker mb-2">Nota de subasta</p>
              <p className="text-sm text-(--color-ink-soft)">
                {vehicle.auction_note}
              </p>
            </Card>
          )}

          {vehicle.source_url && (
            <Card className="p-5">
              <p className="kicker mb-1">Origen</p>
              <a
                href={vehicle.source_url}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all text-sm text-(--color-copper) hover:underline"
              >
                {vehicle.source_url}
              </a>
            </Card>
          )}

          <VehicleFollowUpsCard
            followUps={followUps}
            onAdd={addVehicleFollowUp.bind(null, id)}
          />

          <VehicleQuoteHistoryCard
            quoteHistory={quoteHistory}
            newQuoteHref={newQuoteHref}
          />

          {/* Reservations */}
          <Card className="p-5">
            <VehicleReservations
              reservations={reservations}
              leads={leads}
              isOwner={isOwner}
              isAdminOrOwner={isAdminOrOwner}
              currentUserId={profile.id}
              canCreate={canCreateReservation}
              onCreate={createVehicleReservation.bind(null, id)}
              onConfirm={confirmVehicleReservation.bind(null, id)}
              onRelease={releaseVehicleReservation.bind(null, id)}
              onNotifyWin={notifyReservationWin.bind(null, id)}
            />
          </Card>

          {/* Payments (admin/owner) */}
          {isAdminOrOwner && (
            <Card className="p-5">
              <PaymentsPanel
                payments={payments}
                leadId={vehicle.current_lead_id}
                isAdminOrOwner={isAdminOrOwner}
                onAddPayment={addVehiclePayment.bind(null, id)}
                onSetRefund={setPaymentRefund.bind(null, id)}
              />
            </Card>
          )}
        </div>

        {/* Right column */}
        <div className="space-y-6">
          <Card className="p-5">
            <p className="kicker mb-3">Estado</p>
            <StateChanger
              current={currentState}
              targets={targets}
              onChange={changeVehicleState.bind(null, id)}
            />
          </Card>

          {/* Cliente: solo admin/owner */}
          {isAdminOrOwner && (
            <Card className="p-5">
              <p className="kicker mb-3">Cliente</p>
              <LeadLinker
                leads={leads}
                currentLeadId={vehicle.current_lead_id}
                onLink={linkVehicleToLead.bind(null, id)}
                onUnlink={unlinkVehicleFromLead.bind(null, id)}
                canUnlink={isAdminOrOwner}
              />
            </Card>
          )}

          <Card className="p-5">
            <VehicleInterests
              interests={interests}
              leads={leads}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </Card>

          <VehicleStateHistoryCard history={history} allStates={allStates} />
        </div>
      </div>
    </div>
  )
}
