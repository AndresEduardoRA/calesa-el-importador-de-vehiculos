import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { resolveStateTargets } from '@/features/vehiculos/lib/state-targets'
import { getStateRoleGrants } from '@/features/vehiculos/queries/state-role-grants'
import type { RoleSubjects } from '@/features/auth/lib/role-subjects'
import type {
  Vehicle,
  VehicleState,
  VehicleStateHistory,
  LeadSafe,
  VehiclePayment,
  VehicleFollowUp,
  VehicleInterest,
  VehicleReservation,
  Quote,
  VehicleEstimate,
} from '@/types/database'

export type QuoteHistoryRow = Pick<
  Quote,
  | 'id'
  | 'created_at'
  | 'computed_total_usd_blue'
  | 'computed_total_bob'
  | 'kind'
  | 'status'
  | 'title'
> & {
  creator: { full_name: string } | { full_name: string }[] | null
}

export interface VehicleDetailData {
  vehicle: Vehicle
  allStates: VehicleState[]
  currentState: VehicleState | null
  targets: VehicleState[]
  leads: LeadSafe[]
  payments: VehiclePayment[]
  followUps: VehicleFollowUp[]
  history: VehicleStateHistory[]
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
  /** `roles.key` de la perspectiva activa (RBAC Fase 3: ya no es el enum).
   *  Sólo decide qué secciones comerciales se cargan (pagos). */
  role: string,
  /** Roles reales y perspectiva (`getRoleSubjects()`): qué destinos ofrece
   *  «Cambiar estado». */
  subjects: RoleSubjects,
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
  const [{ data: states }, { data: transitions }, grants] = await Promise.all([
    supabase.from('vehicle_states').select('*').order('sort_order'),
    supabase.from('vehicle_state_transitions').select('*'),
    getStateRoleGrants(),
  ])

  const allStates = states ?? []
  const currentState =
    allStates.find((st) => st.id === vehicle.current_state_id) ?? null

  // Destinos válidos: ver `resolveStateTargets` (compartido con la página de
  // detalle logístico).
  const targets = resolveStateTargets({
    allStates,
    transitions: transitions ?? [],
    currentState,
    grants,
    subjects,
  })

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
      .returns<VehicleStateHistory[]>(),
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
        // `vehicles` es inventario USA (el catálogo China/Oficina vive en
        // otras tablas): el default que aplica acá es siempre el de ese
        // origen, nunca el global.
        .select('quote_exchange_mode_usa')
        .eq('id', 1)
        .maybeSingle(),
    ])

  const estimate = estimateResult.data as VehicleEstimate | null
  const exchangeMode = (settingsResult.data?.quote_exchange_mode_usa ??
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
