import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type {
  EventRow,
  FollowUp,
  VehicleFollowUp,
  FollowUpStatus,
} from '@/types/database'

export type AdvisorReminder =
  | {
      origin: 'event'
      id: string
      date: string
      status: FollowUpStatus
      event: EventRow
    }
  | {
      origin: 'lead_follow_up'
      id: string
      date: string
      status: FollowUpStatus
      followUp: FollowUp
      leadId: string
      leadName: string
    }
  | {
      origin: 'vehicle_follow_up'
      id: string
      date: string
      status: FollowUpStatus
      followUp: VehicleFollowUp
      vehicleId: string
      vehicleLabel: string
    }

// pending: sin ventana de fecha (un vencido de hace meses sigue siendo
// relevante), tope duro para no traer un feed sin fin.
const PENDING_LIMIT = 80
// completed/cancelled: es historial, se acota a lo reciente.
const CLOSED_LIMIT = 50
const CLOSED_WINDOW_DAYS = 30

export interface AdvisorRemindersResult {
  reminders: AdvisorReminder[]
  /** true si hay más recordatorios de los que devuelve `reminders` (tope). */
  truncated: boolean
}

/**
 * Recordatorios del asesor: eventos que le corresponden (creados por él,
 * públicos, o donde es destinatario — replica la política RLS
 * "events: leer" pero SIN el bypass de admin/owner, porque este feed es "mis
 * recordatorios", no la agenda completa) + sus follow_ups de leads y de
 * vehículos, normalizados a un tipo común y ordenados por fecha.
 *
 * El orden de la query (por `happened_at`/`starts_at`) es una heurística
 * para decidir qué filas sobreviven el `limit` cuando hay más de las
 * permitidas — el orden final que ve el usuario se recalcula en memoria una
 * vez unificadas las tres fuentes (ver `date` de cada item).
 */
export async function getAdvisorReminders(
  profileId: string,
  status: FollowUpStatus,
): Promise<AdvisorRemindersResult> {
  const supabase = await createClient()
  const ascending = status === 'pending'
  const limit = status === 'pending' ? PENDING_LIMIT : CLOSED_LIMIT
  const windowStart =
    status === 'pending'
      ? null
      : new Date(
          Date.now() - CLOSED_WINDOW_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString()

  const { data: recipientRows } = await supabase
    .from('event_recipients')
    .select('event_id')
    .eq('advisor_id', profileId)
  const recipientEventIds = (recipientRows ?? []).map((r) => r.event_id)

  let eventsQuery = supabase
    .from('events')
    .select('*')
    .is('deleted_at', null)
    .eq('status', status)
    .or(
      [
        `created_by.eq.${profileId}`,
        'visibility.eq.public',
        ...(recipientEventIds.length > 0
          ? [`id.in.(${recipientEventIds.join(',')})`]
          : []),
      ].join(','),
    )
  if (windowStart) {
    eventsQuery = eventsQuery.gte('starts_at', windowStart)
  }

  let leadFollowUpsQuery = supabase
    .from('follow_ups')
    .select('*, lead:leads(id, full_name)')
    .eq('advisor_id', profileId)
    .eq('status', status)
    .is('deleted_at', null)
  if (windowStart) {
    leadFollowUpsQuery = leadFollowUpsQuery.gte('happened_at', windowStart)
  }

  let vehicleFollowUpsQuery = supabase
    .from('vehicle_follow_ups')
    .select('*, vehicle:vehicles(id, name)')
    .eq('created_by', profileId)
    .eq('status', status)
    .is('deleted_at', null)
  if (windowStart) {
    vehicleFollowUpsQuery = vehicleFollowUpsQuery.gte(
      'happened_at',
      windowStart,
    )
  }

  const [eventsResult, leadFollowUpsResult, vehicleFollowUpsResult] =
    await Promise.all([
      eventsQuery
        .order('starts_at', { ascending })
        .limit(limit)
        .returns<EventRow[]>(),
      leadFollowUpsQuery
        .order('happened_at', { ascending })
        .limit(limit)
        .returns<
          (FollowUp & { lead: { id: string; full_name: string } | null })[]
        >(),
      vehicleFollowUpsQuery
        .order('happened_at', { ascending })
        .limit(limit)
        .returns<
          (VehicleFollowUp & { vehicle: { id: string; name: string } | null })[]
        >(),
    ])

  const events: AdvisorReminder[] = (eventsResult.data ?? []).map((event) => ({
    origin: 'event',
    id: event.id,
    date: event.starts_at,
    status: event.status,
    event,
  }))

  const leadReminders = (
    leadFollowUpsResult.data ?? []
  ).flatMap<AdvisorReminder>((followUp) => {
    if (followUp.lead == null) {
      return []
    }
    return [
      {
        origin: 'lead_follow_up',
        id: followUp.id,
        date: followUp.reminder_at ?? followUp.happened_at,
        status: followUp.status,
        followUp,
        leadId: followUp.lead.id,
        leadName: followUp.lead.full_name,
      },
    ]
  })

  const vehicleReminders = (
    vehicleFollowUpsResult.data ?? []
  ).flatMap<AdvisorReminder>((followUp) => {
    if (followUp.vehicle == null) {
      return []
    }
    return [
      {
        origin: 'vehicle_follow_up',
        id: followUp.id,
        date: followUp.reminder_at ?? followUp.happened_at,
        status: followUp.status,
        followUp,
        vehicleId: followUp.vehicle.id,
        vehicleLabel: followUp.vehicle.name,
      },
    ]
  })

  const combined = [...events, ...leadReminders, ...vehicleReminders].sort(
    (a, b) =>
      ascending ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
  )

  return {
    reminders: combined.slice(0, limit),
    truncated: combined.length > limit,
  }
}
