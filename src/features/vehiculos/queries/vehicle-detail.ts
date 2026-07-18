import 'server-only'

import { createClient } from '@/lib/supabase/server'
import type {
  Vehicle,
  LeadSafe,
  VehiclePayment,
  VehicleFollowUp,
  VehicleInterest,
  VehicleReservation,
} from '@/types/database'

/** Estado del workflow con `is_final` (variante que consume el detalle). */
export type VehicleStateFull = {
  id: string
  name: string
  color: string
  is_initial: boolean
  allowed_roles: string[]
  is_final: boolean
}

export type StateHistoryRow = {
  id: string
  vehicle_id: string
  from_state_id: string
  to_state_id: string
  changed_at: string
  note: string | null
}

export type QuoteHistoryRow = {
  id: string
  created_at: string
  computed_total_usd_blue: number | null
  computed_total_bob: number | null
  kind: string
  status: string
  title: string | null
  creator: { full_name: string } | { full_name: string }[] | null
}

export type VehicleEstimate = {
  total_usd: number
  total_usd_blue: number
  total_bob: number
  total_unified: number
  kind: string
  quote_id: string | null
}

export type VehicleDetailData = {
  vehicle: Vehicle
  allStates: VehicleStateFull[]
  currentState: VehicleStateFull | null
  targets: VehicleStateFull[]
  leads: LeadSafe[]
  payments: VehiclePayment[]
  followUps: VehicleFollowUp[]
  history: StateHistoryRow[]
  interests: VehicleInterest[]
  reservations: VehicleReservation[]
  quoteHistory: QuoteHistoryRow[]
  estimate: VehicleEstimate | null
  exchangeMode: string
  canCreateReservation: boolean
}

/**
 * Todo el estado de datos de la página de detalle de vehículo. Devuelve `null`
 * si el vehículo no existe (la página resuelve `notFound()`).
 */
export async function getVehicleDetailData(
  id: string,
  role: string,
): Promise<VehicleDetailData | null> {
  const supabase = await createClient()
  const isAdminOrOwner = role === 'admin' || role === 'owner'

  const { data: vehicle } = await supabase
    .from('vehicles')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle<Vehicle>()

  if (!vehicle) {
    return null
  }

  // Load all states + transitions for the vehicle workflow.
  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from('vehicle_states')
      .select('*')
      .order('sort_order')
      .returns<VehicleStateFull[]>(),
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
  let targets: VehicleStateFull[] = []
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
      .returns<StateHistoryRow[]>(),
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

  const hasConfirmedReservation = (reservations ?? []).some(
    (r) => r.status === 'confirmed',
  )
  const canCreateReservation =
    !hasConfirmedReservation && !vehicle.current_lead_id

  const [{ data: quoteHistory }, estimateResult, settingsResult] =
    await Promise.all([
      supabase
        .from('quotes')
        .select(
          'id, created_at, computed_total_usd_blue, computed_total_bob, kind, status, title, creator:profiles!quotes_created_by_fkey(full_name)',
        )
        .eq('vehicle_id', id)
        .order('created_at', { ascending: false })
        .limit(10)
        .returns<QuoteHistoryRow[]>(),
      supabase.rpc('get_vehicle_estimate', { p_vehicle_id: id }),
      supabase
        .from('app_settings')
        .select('quote_exchange_mode')
        .eq('id', 1)
        .maybeSingle(),
    ])

  const estimate = estimateResult.data as VehicleEstimate | null
  const exchangeMode = (settingsResult.data?.quote_exchange_mode ??
    'both') as string

  return {
    vehicle,
    allStates,
    currentState,
    targets,
    leads: leads ?? [],
    payments,
    followUps: followUps ?? [],
    history: history ?? [],
    interests: interests ?? [],
    reservations: reservations ?? [],
    quoteHistory: quoteHistory ?? [],
    estimate,
    exchangeMode,
    canCreateReservation,
  }
}
