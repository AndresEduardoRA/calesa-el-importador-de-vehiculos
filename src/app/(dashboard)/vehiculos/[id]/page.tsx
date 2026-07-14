import { notFound } from 'next/navigation'
import Link from 'next/link'
import { Pencil, History, MessageSquare, FileText, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { Card, PageHeader, BackLink } from '@/components/ui/ui'
import { StateChanger } from '@/features/vehiculos/components/state-changer'
import {
  AddVehicleFollowUp,
  LeadLinker,
  DeleteVehicleButton,
  VehicleInterests,
  VehicleReservations,
  PaymentsPanel,
} from '@/features/vehiculos/components/vehicle-detail-parts'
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
import {
  fmtUsd,
  fmtDateTime,
  fmtBob,
  relativeTime,
  followUpTypeLabel,
} from '@/lib/utils'
import { formatAuction } from '@/lib/dates'
import { VehicleImageGallery } from '@/features/vehiculos/components/vehicle-image-gallery'
import type {
  Vehicle,
  LeadSafe,
  VehiclePayment,
  VehicleFollowUp,
  VehicleInterest,
  VehicleReservation,
  // StateHistory,
} from '@/types/database'

export const dynamic = 'force-dynamic'

export default async function VehicleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const supabase = await createClient()
  const isOwner = role === 'owner'
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle<Vehicle>()

  if (!vehicle) notFound()

  // Load all states + transitions for the vehicle workflow.
  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<
        {
          id: string
          name: string
          color: string
          is_initial: boolean
          allowed_roles: string[]
          is_final: boolean
        }[]
      >(),
    supabase
      .from('vehicle_state_transitions')
      .select('*')
      .returns<{ id: string; from_state_id: string; to_state_id: string }[]>(),
  ])

  const allStates = states ?? []
  const currentState =
    allStates.find((st) => st.id === vehicle.current_state_id) ?? null

  // Allowed targets: configured transitions from current state, otherwise the
  // initial states (matching the RPC's behaviour when no state is set).
  let targets: {
    id: string
    name: string
    color: string
    is_initial: boolean
    allowed_roles: string[]
    is_final: boolean
  }[] = []
  if (currentState) {
    const allowed = (transitions ?? [])
      .filter((t) => t.from_state_id === currentState.id)
      .map((t) => t.to_state_id)
    targets = allStates.filter((st) => allowed.includes(st.id))
  } else {
    targets = allStates.filter((st) => st.is_initial)
  }
  // Only show states this role may move to.
  targets = targets.filter(
    (st) => st.allowed_roles.length === 0 || st.allowed_roles.includes(role),
  )

  // Accessible leads (for linking).
  const { data: leads } = await supabase
    .from('leads_safe')
    .select('id, full_name, type')
    .order('full_name')
    .returns<LeadSafe[]>()

  // Payments (admin/owner per RLS).
  let payments: VehiclePayment[] = []
  if (isAdminOrOwner) {
    const { data } = await supabase
      .from('vehicle_payments')
      .select('*')
      .eq('vehicle_id', id)
      .is('deleted_at', null)
      .order('payment_date', { ascending: false })
      .returns<VehiclePayment[]>()
    payments = data ?? []
  }

  // Follow-ups, history, interests, reservations.
  const [
    { data: followUps },
    { data: history },
    { data: interests },
    { data: reservations },
  ] = await Promise.all([
    supabase
      .from('vehicle_follow_ups')
      .select('*')
      .eq('vehicle_id', id)
      .is('deleted_at', null)
      .order('happened_at', { ascending: false })
      .returns<VehicleFollowUp[]>(),
    supabase
      .from('vehicle_state_history')
      .select('*')
      .eq('vehicle_id', id)
      .order('changed_at', { ascending: false })
      .returns<
        {
          id: string
          vehicle_id: string
          from_state_id: string
          to_state_id: string
          changed_at: string
          note: string | null
        }[]
      >(),
    supabase
      .from('vehicle_interests')
      .select('*')
      .eq('vehicle_id', id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .returns<VehicleInterest[]>(),
    supabase
      .from('vehicle_reservations')
      .select('*')
      .eq('vehicle_id', id)
      .order('created_at', { ascending: false })
      .returns<VehicleReservation[]>(),
  ])

  const stateName = (sid: string | null) =>
    allStates.find((st) => st.id === sid)?.name ?? '—'

  const hasConfirmedReservation = (reservations ?? []).some(
    (r) => r.status === 'confirmed',
  )
  const canCreateReservation =
    !hasConfirmedReservation && !vehicle.current_lead_id

  const vehicleImages = [
    vehicle.image_url,
    vehicle.image_url_2,
    vehicle.image_url_3,
    vehicle.image_url_4,
    vehicle.image_url_5,
  ].filter((u): u is string => !!u)

  const [{ data: quoteHistory }, estimateResult, settingsResult] =
    await Promise.all([
      supabase
        .from('quotes')
        .select(
          'id, created_at, computed_total_usd_blue, computed_total_bob, kind, status, title, creator:profiles!quotes_created_by_fkey(full_name)',
        )
        .eq('vehicle_id', id)
        .order('created_at', { ascending: false })
        .limit(10),
      supabase.rpc('get_vehicle_estimate', { p_vehicle_id: id }),
      supabase
        .from('app_settings')
        .select('quote_exchange_mode')
        .eq('id', 1)
        .maybeSingle(),
    ])

  const estimate = estimateResult.data as {
    total_usd: number
    total_usd_blue: number
    total_bob: number
    total_unified: number
    kind: string
    quote_id: string | null
  } | null
  const exchangeMode = (settingsResult.data?.quote_exchange_mode ??
    'both') as string

  // Build "Nueva cotización" URL prefilling vehicle
  const newQuoteParams = new URLSearchParams({
    vehicle_id: vehicle.id,
    vehicle_name: vehicle.name,
    vehicle_lot: vehicle.lot,
  })
  if (vehicle.image_url) newQuoteParams.set('vehicle_image', vehicle.image_url)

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
            <Link
              href={`/cotizaciones/nuevo?${newQuoteParams.toString()}`}
              className="btn btn-copper btn-sm"
            >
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
          <Card className="overflow-hidden">
            <VehicleImageGallery
              images={vehicleImages}
              alt={vehicle.name}
              containerClassName="aspect-[16/9] w-full"
            />
            <div className="grid grid-cols-2 gap-px bg-(--color-line) sm:grid-cols-3">
              {estimate ? (
                <div className="bg-(--color-surface-1) p-3">
                  <p className="mb-1 text-[0.65rem] font-medium uppercase tracking-wider text-(--color-ink-faint)">
                    Estimado
                  </p>
                  {(exchangeMode === 'both' || exchangeMode === 'blue') && (
                    <p className="tabular text-sm font-semibold text-(--color-copper)">
                      {fmtUsd(estimate.total_usd_blue)}
                    </p>
                  )}
                  {(exchangeMode === 'both' || exchangeMode === 'official') && (
                    <p className="tabular text-xs text-(--color-ink-faint)">
                      {fmtBob(estimate.total_bob)}
                    </p>
                  )}
                </div>
              ) : (
                <Spec label="Estimado" value="—" />
              )}
              <Spec label="Año" value={vehicle.year ?? '—'} />
              <Spec
                label="Fin subasta"
                value={
                  vehicle.auction_end_at
                    ? formatAuction(
                        vehicle.auction_end_at,
                        vehicle.yard_time_zone,
                      )
                    : '—'
                }
              />
              <Spec label="VIN" value={vehicle.vin ?? '—'} />
            </div>
          </Card>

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

          {/* Follow-ups */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <MessageSquare size={16} className="text-(--color-copper)" />{' '}
                Seguimiento
              </h2>
              <AddVehicleFollowUp action={addVehicleFollowUp.bind(null, id)} />
            </div>
            {followUps && followUps.length > 0 ? (
              <ul className="space-y-3">
                {followUps.map((f) => (
                  <li
                    key={f.id}
                    className="rounded border border-(--color-line) bg-(--color-surface-2) p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge">{followUpTypeLabel[f.type]}</span>
                      <span className="text-xs text-(--color-ink-faint)">
                        {fmtDateTime(f.happened_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{f.summary}</p>
                    {f.detail && (
                      <p className="mt-1 text-sm text-(--color-ink-soft)">
                        {f.detail}
                      </p>
                    )}
                    {f.is_reminder && f.reminder_at && (
                      <p className="mt-2 text-xs text-(--color-copper)">
                        ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">
                Sin notas todavía.
              </p>
            )}
          </Card>

          {/* Quote history */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <FileText size={16} className="text-(--color-copper)" />{' '}
                Cotizaciones
                {quoteHistory && quoteHistory.length > 0 && (
                  <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
                    {quoteHistory.length}
                  </span>
                )}
              </h2>
              <Link
                href={`/cotizaciones/nuevo?${newQuoteParams.toString()}`}
                className="btn btn-ghost btn-sm"
              >
                <Plus size={13} /> Nueva
              </Link>
            </div>
            {quoteHistory && quoteHistory.length > 0 ? (
              <ul className="space-y-2">
                {quoteHistory.map((q) => {
                  const cr = (
                    Array.isArray(q.creator) ? q.creator[0] : q.creator
                  ) as { full_name: string } | null
                  return (
                    <li
                      key={q.id}
                      className="flex items-center justify-between gap-3 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {(q.title as string | null) ?? 'Sin título'}
                          {q.kind === 'final' && (
                            <span className="ml-1.5 badge badge-pine text-[10px]">
                              Final
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-(--color-ink-faint)">
                          {relativeTime(q.created_at as string)}
                          {cr?.full_name ? ` · ${cr.full_name}` : ''}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-semibold">
                          {fmtUsd(q.computed_total_usd_blue as number)}
                        </p>
                        <p className="text-xs text-(--color-ink-soft)">
                          {fmtBob(q.computed_total_bob as number)}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">
                Sin cotizaciones para este vehículo.
              </p>
            )}
          </Card>

          {/* Reservations */}
          <Card className="p-5">
            <VehicleReservations
              reservations={reservations ?? []}
              leads={leads ?? []}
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
                leads={leads ?? []}
                currentLeadId={vehicle.current_lead_id}
                onLink={linkVehicleToLead.bind(null, id)}
                onUnlink={unlinkVehicleFromLead.bind(null, id)}
                canUnlink={isAdminOrOwner}
              />
            </Card>
          )}

          <Card className="p-5">
            <VehicleInterests
              interests={interests ?? []}
              leads={leads ?? []}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <History size={16} className="text-(--color-copper)" /> Historial
              de estados
            </h2>
            {history && history.length > 0 ? (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="flex gap-3 text-sm">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-(--color-copper)" />
                    <div>
                      <p>
                        <span className="text-(--color-ink-faint)">
                          {stateName(h.from_state_id)}
                        </span>{' '}
                        →{' '}
                        <span className="font-medium">
                          {stateName(h.to_state_id)}
                        </span>
                      </p>
                      <p className="text-xs text-(--color-ink-faint)">
                        {fmtDateTime(h.changed_at)}
                      </p>
                      {h.note && (
                        <p className="mt-0.5 text-xs text-(--color-ink-soft)">
                          {h.note}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">
                Sin cambios de estado.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

function Spec({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="bg-(--color-surface) px-4 py-3">
      <p className="text-xs text-(--color-ink-faint)">{label}</p>
      <p className="tabular mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}
