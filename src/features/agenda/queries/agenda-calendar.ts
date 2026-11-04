import 'server-only'
import { createClient } from '@/lib/supabase/server'
import type { AgendaEventRow, Profile } from '@/types/database'

export interface AgendaCalendarData {
  advisors: Pick<Profile, 'id' | 'full_name'>[]
  events: AgendaEventRow[]
  /** Nombres de quienes crearon los eventos traídos — acotado a los ids de
   *  `created_by` realmente presentes en `events`, nunca un fetch abierto. */
  creators: Pick<Profile, 'id' | 'full_name'>[]
  /** event_id → advisor_ids destinatarios, acotado a los eventos con
   *  `visibility === 'selected'` realmente presentes en `events`. */
  recipientsByEvent: Record<string, string[]>
}

/**
 * Eventos en `[startsAtISO, endsAtExclusiveISO)` (instantes UTC ya resueltos
 * por el caller a partir del rango de la grilla visible). Sin filtro de
 * `status`: el estado se comunica visualmente en la grilla (color + tachado),
 * no recortando filas — a diferencia de `agenda-list.ts`. No se agrega ningún
 * filtro de asesor porque no existe ninguno hoy en la UI de agenda.
 *
 * Lee de `events_agenda`, NO de `events`, y la diferencia es de seguridad, no
 * de comodidad: desde `20260904060000` la policy `"events: leer"` tiene una
 * quinta rama (`can_access_event`) que da lectura a cualquier miembro de una
 * conversación donde se posteó la ficha del evento. Esa rama existe para que
 * la ficha abra EN EL CHAT; delegarle también el filtrado de la agenda metía
 * un evento `private` ajeno en el calendario de todos los miembros de esa
 * conversación (incidente del 2026-09-04, ver `20260904080000`). La vista
 * aplica las cuatro ramas históricas y deja afuera la quinta.
 *
 * `advisors` duplica la consulta de `agenda-list.ts` (~6 líneas) a
 * propósito: ese archivo queda intocado, y `NewEventForm` sigue
 * necesitando la lista para su checklist de destinatarios.
 */
export async function getAgendaCalendarData(
  startsAtISO: string,
  endsAtExclusiveISO: string,
): Promise<AgendaCalendarData> {
  const supabase = await createClient()

  const [advisorsResult, eventsResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name')
      .eq('role', 'advisor')
      .eq('is_active', true)
      .eq('is_blocked', false)
      .order('full_name')
      .returns<Pick<Profile, 'id' | 'full_name'>[]>(),
    supabase
      .from('events_agenda')
      .select('*')
      .is('deleted_at', null)
      .gte('starts_at', startsAtISO)
      .lt('starts_at', endsAtExclusiveISO)
      .order('starts_at', { ascending: true })
      .returns<AgendaEventRow[]>(),
  ])

  const events = eventsResult.data ?? []
  const creatorIds = Array.from(new Set(events.map((e) => e.created_by)))
  const selectedEventIds = events
    .filter((e) => e.visibility === 'selected')
    .map((e) => e.id)

  const [creatorsResult, recipientsResult] = await Promise.all([
    creatorIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', creatorIds)
          .returns<Pick<Profile, 'id' | 'full_name'>[]>()
      : Promise.resolve({ data: [] as Pick<Profile, 'id' | 'full_name'>[] }),
    selectedEventIds.length > 0
      ? supabase
          .from('event_recipients')
          .select('event_id, advisor_id')
          .in('event_id', selectedEventIds)
          .returns<{ event_id: string; advisor_id: string }[]>()
      : Promise.resolve({
          data: [] as { event_id: string; advisor_id: string }[],
        }),
  ])

  const recipientsByEvent: Record<string, string[]> = {}
  for (const row of recipientsResult.data ?? []) {
    const list = recipientsByEvent[row.event_id]
    if (list) {
      list.push(row.advisor_id)
    } else {
      recipientsByEvent[row.event_id] = [row.advisor_id]
    }
  }

  return {
    advisors: advisorsResult.data ?? [],
    events,
    creators: creatorsResult.data ?? [],
    recipientsByEvent,
  }
}

export interface AgendaHeaderCounts {
  today: number
  week: number
}

/**
 * Contadores de "hoy"/"esta semana" para el chip del header de página —
 * independientes del rango que trae `getAgendaCalendarData`, que está
 * acotado a la vista activa (en Día ese rango es un solo día, insuficiente
 * para "esta semana"; y si el usuario navegó a otro mes/semana, "hoy" ni
 * siquiera cae dentro de ese rango). Los cuatro instantes ya vienen
 * resueltos por el caller a partir de la semana real (lunes-domingo) que
 * contiene hoy, no la que esté navegando el usuario.
 */
export async function getAgendaHeaderCounts(
  todayStartISO: string,
  todayEndExclusiveISO: string,
  weekStartISO: string,
  weekEndExclusiveISO: string,
): Promise<AgendaHeaderCounts> {
  const supabase = await createClient()

  const [todayResult, weekResult] = await Promise.all([
    supabase
      .from('events_agenda')
      .select('id', { count: 'exact' })
      .limit(0)
      .is('deleted_at', null)
      .gte('starts_at', todayStartISO)
      .lt('starts_at', todayEndExclusiveISO),
    supabase
      .from('events_agenda')
      .select('id', { count: 'exact' })
      .limit(0)
      .is('deleted_at', null)
      .gte('starts_at', weekStartISO)
      .lt('starts_at', weekEndExclusiveISO),
  ])

  return {
    today: todayResult.count ?? 0,
    week: weekResult.count ?? 0,
  }
}
