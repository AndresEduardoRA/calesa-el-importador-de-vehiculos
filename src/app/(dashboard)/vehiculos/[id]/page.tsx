import { notFound } from 'next/navigation'
import {
  Info,
  FileText,
  MessageSquare,
  Images,
  UserRound,
  Heart,
  CalendarCheck,
  Wallet,
  History,
  Settings2,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { BackLink } from '@/components/ui/ui'
import { AccordionSection } from '@/components/ui/accordion-section'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { fmtDateTime } from '@/lib/dates'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import {
  LeadLinker,
  DeleteVehicleButton,
  VehicleInterests,
  VehicleReservations,
  PaymentsPanel,
  EditVehicleButton,
} from '@/features/vehiculos/components/vehicle-detail'
import {
  VehicleOverviewCard,
  VehicleFollowUpsCard,
  VehicleQuoteHistoryCard,
  VehicleStateHistoryCard,
  VehicleSpecsAccordions,
  VehicleAuctionSummaryCard,
  VehiclePhotosTab,
} from '@/features/vehiculos/components/vehicle-detail-sections'
import {
  changeVehicleState,
  linkVehicleToLead,
  unlinkVehicleFromLead,
  addVehiclePayment,
  addVehicleFollowUp,
  updateVehicleFollowUp,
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

  const canManageDelete =
    isOwner || role === 'admin' || profile.id === vehicle.created_by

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

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      icon: <Info size={15} />,
      content: (
        <div className="space-y-4">
          <VehicleOverviewCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
          />
          <VehicleSpecsAccordions vehicle={vehicle} />
          <AccordionSection
            title="Metadatos"
            icon={<Info size={16} className="text-(--color-copper)" />}
          >
            <div className="divide-y divide-(--color-line)">
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Creado el</span>
                <span className="text-right font-medium">
                  {fmtDateTime(vehicle.created_at)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="text-(--color-ink-faint)">Actualizado el</span>
                <span className="text-right font-medium">
                  {fmtDateTime(vehicle.updated_at)}
                </span>
              </div>
            </div>
          </AccordionSection>
        </div>
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      count: quoteHistory.length,
      content: (
        <VehicleQuoteHistoryCard
          quoteHistory={quoteHistory}
          newQuoteHref={newQuoteHref}
        />
      ),
    },
    {
      key: 'seguimientos',
      label: 'Seguimientos',
      icon: <MessageSquare size={15} />,
      count: followUps.length,
      content: (
        <VehicleFollowUpsCard
          followUps={followUps}
          onAdd={addVehicleFollowUp.bind(null, id)}
          onUpdate={(followUpId, fd) =>
            updateVehicleFollowUp(id, followUpId, fd)
          }
        />
      ),
    },
    {
      key: 'fotos',
      label: 'Fotos',
      icon: <Images size={15} />,
      content: <VehiclePhotosTab vehicle={vehicle} />,
    },
  ]

  return (
    <div className="section space-y-6">
      <BackLink href="/vehiculos" label="Inventario" />

      {/* Cabecera fija: identidad + acciones principales */}
      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="badge">Lote {vehicle.lot}</span>
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {vehicle.name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StateChanger
              current={currentState}
              targets={targets}
              onChange={changeVehicleState.bind(null, id)}
            />
            <EditVehicleButton vehicle={vehicle} />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal: contenido voluminoso en tabs */}
        <div className="lg:col-span-2">
          <DetailTabs tabs={tabs} ariaLabel="Detalle del vehículo" />
        </div>

        {/* Columna lateral: ficha resumida */}
        <div className="space-y-4">
          <VehicleAuctionSummaryCard
            vehicle={vehicle}
            estimate={estimate}
            exchangeMode={exchangeMode}
            currentState={currentState}
          />

          {isAdminOrOwner && (
            <AccordionSection
              title="Cliente"
              icon={<UserRound size={16} className="text-(--color-copper)" />}
            >
              <LeadLinker
                leads={leads}
                currentLeadId={vehicle.current_lead_id}
                onLink={linkVehicleToLead.bind(null, id)}
                onUnlink={unlinkVehicleFromLead.bind(null, id)}
                canUnlink={isAdminOrOwner}
              />
            </AccordionSection>
          )}

          <AccordionSection
            title="Intereses"
            icon={<Heart size={16} className="text-(--color-copper)" />}
          >
            <VehicleInterests
              interests={interests}
              leads={leads}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </AccordionSection>

          <AccordionSection
            title="Reservas"
            icon={<CalendarCheck size={16} className="text-(--color-copper)" />}
          >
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
          </AccordionSection>

          {isAdminOrOwner && (
            <AccordionSection
              title="Pagos"
              icon={<Wallet size={16} className="text-(--color-copper)" />}
            >
              <PaymentsPanel
                payments={payments}
                leadId={vehicle.current_lead_id}
                isAdminOrOwner={isAdminOrOwner}
                onAddPayment={addVehiclePayment.bind(null, id)}
                onSetRefund={setPaymentRefund.bind(null, id)}
              />
            </AccordionSection>
          )}

          <AccordionSection
            title="Historial de estados"
            icon={<History size={16} className="text-(--color-copper)" />}
          >
            <VehicleStateHistoryCard history={history} allStates={allStates} />
          </AccordionSection>

          {canManageDelete && (
            <AccordionSection
              title="Acciones"
              icon={<Settings2 size={16} className="text-(--color-copper)" />}
            >
              <DeleteVehicleButton onDelete={deleteVehicle.bind(null, id)} />
            </AccordionSection>
          )}
        </div>
      </div>
    </div>
  )
}
