import 'server-only'
import { createClient } from '@/lib/supabase/server'

/**
 * Medianoche de Bolivia del día en que `confirm_web_contact`/
 * `link_web_contact_to_lead` quedaron alcanzables desde la UI (commit
 * `45c253f`, `WebContactActions`/`LinkWebContactLeadModal`). Antes de este
 * instante ninguna solicitud podía cerrarse como contactada — las RPC ya
 * existían en SQL desde el 1 de septiembre, pero sin policy de `UPDATE` para
 * el asesor sobre `web_contact_requests` (son `SECURITY DEFINER`) no había
 * forma de invocarlas. Toda solicitud `assigned` anterior venció y se
 * reasignó por fuerza. `web_advisor_queue.contacted_total`/`expired_total`
 * (y por lo tanto `web_queue_status.tasa_contacto_pct`) son contadores de por
 * vida que nunca se resetean, así que arrastran esa ventana rota para
 * siempre — no se usan acá. Ver docs/DECISIONES.md.
 */
const CONTACT_RATE_MEASURABLE_SINCE = '2026-09-11T04:00:00Z'

export interface AdvisorQueueRow {
  advisorId: string
  fullName: string
  avatarUrl: string | null
  /** false = asesor activo sin fila en `web_advisor_queue` (debería crearla el trigger `trg_profiles_web_queue`; si no, hay que investigar). */
  hasQueueRow: boolean
  isEnabled: boolean | null
  isAvailable: boolean | null
  hasPublicWhatsapp: boolean | null
  lastAssignedAt: string | null
  /** Solicitudes `assigned` (no directas) con el reloj corriendo ahora mismo. */
  abiertas: number | null
  cupo: number | null
  /** Contadas desde CONTACT_RATE_MEASURABLE_SINCE, no de por vida. */
  contactedPeriod: number
  expiredPeriod: number
  totalPeriod: number
  /** null = sin solicitudes en el período medible (no 0 — no es lo mismo "nunca contactó" que "no hay con qué medirlo"). */
  tasaContactoPeriodoPct: number | null
}

export interface ColaWebDashboardData {
  advisors: AdvisorQueueRow[]
  /**
   * Visitantes que tocaron «Contactar asesor» y no había nadie con cupo: se
   * quedaron con el WhatsApp general en vez de una persona. No se acota al
   * corte de arriba — es un problema de disponibilidad/cupo, no de
   * confirmación, y `status = 'unassigned'` se registra bien desde el 1 de
   * septiembre.
   */
  unassignedLast30Days: number
  unassignedTotal: number
  measurableSinceISO: string
}

interface QueueStatusRow {
  advisor_id: string | null
  full_name: string | null
  avatar_url: string | null
  is_enabled: boolean | null
  is_available: boolean | null
  tiene_whatsapp_publico: boolean | null
  last_assigned_at: string | null
  abiertas: number | null
  cupo: number | null
}

export async function getColaWebDashboardData(): Promise<ColaWebDashboardData> {
  const supabase = await createClient()

  const [
    { data: queueRows },
    { data: advisorProfiles },
    { data: periodRequests },
    { count: unassignedTotal },
    { count: unassignedLast30Days },
  ] = await Promise.all([
    supabase
      .from('web_queue_status')
      .select(
        'advisor_id, full_name, avatar_url, is_enabled, is_available, tiene_whatsapp_publico, last_assigned_at, abiertas, cupo',
      )
      .returns<QueueStatusRow[]>(),
    supabase
      .from('profiles')
      .select('id, full_name, avatar_url')
      .eq('role', 'advisor')
      .eq('is_active', true)
      .eq('is_blocked', false)
      .returns<
        { id: string; full_name: string; avatar_url: string | null }[]
      >(),
    supabase
      .from('web_contact_requests')
      .select('advisor_id, status')
      .eq('is_direct', false)
      .not('advisor_id', 'is', null)
      .gte('created_at', CONTACT_RATE_MEASURABLE_SINCE)
      .returns<{ advisor_id: string | null; status: string }[]>(),
    supabase
      .from('web_contact_requests')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('status', 'unassigned'),
    supabase
      .from('web_contact_requests')
      .select('id', { count: 'exact' })
      .limit(0)
      .eq('status', 'unassigned')
      .gte(
        'created_at',
        new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      ),
  ])

  const periodStats = new Map<
    string,
    { contacted: number; expired: number; total: number }
  >()
  for (const r of periodRequests ?? []) {
    if (r.advisor_id == null) {
      continue
    }
    const stats = periodStats.get(r.advisor_id) ?? {
      contacted: 0,
      expired: 0,
      total: 0,
    }
    stats.total += 1
    if (r.status === 'contacted') {
      stats.contacted += 1
    } else if (r.status === 'expired') {
      stats.expired += 1
    }
    periodStats.set(r.advisor_id, stats)
  }

  const byAdvisorId = new Map((queueRows ?? []).map((q) => [q.advisor_id, q]))

  const advisors: AdvisorQueueRow[] = (advisorProfiles ?? []).map((p) => {
    const q = byAdvisorId.get(p.id)
    const stats = periodStats.get(p.id) ?? {
      contacted: 0,
      expired: 0,
      total: 0,
    }

    return {
      advisorId: p.id,
      fullName: p.full_name,
      avatarUrl: p.avatar_url,
      hasQueueRow: q != null,
      isEnabled: q?.is_enabled ?? null,
      isAvailable: q?.is_available ?? null,
      hasPublicWhatsapp: q?.tiene_whatsapp_publico ?? null,
      lastAssignedAt: q?.last_assigned_at ?? null,
      abiertas: q?.abiertas ?? null,
      cupo: q?.cupo ?? null,
      contactedPeriod: stats.contacted,
      expiredPeriod: stats.expired,
      totalPeriod: stats.total,
      tasaContactoPeriodoPct:
        stats.total === 0
          ? null
          : Math.round((1000 * stats.contacted) / stats.total) / 10,
    }
  })

  advisors.sort((a, b) => {
    if (a.hasQueueRow !== b.hasQueueRow) {
      return a.hasQueueRow ? 1 : -1
    }
    if (a.tasaContactoPeriodoPct == null && b.tasaContactoPeriodoPct == null) {
      return a.fullName.localeCompare(b.fullName)
    }
    if (a.tasaContactoPeriodoPct == null) {
      return 1
    }
    if (b.tasaContactoPeriodoPct == null) {
      return -1
    }
    if (a.tasaContactoPeriodoPct !== b.tasaContactoPeriodoPct) {
      return a.tasaContactoPeriodoPct - b.tasaContactoPeriodoPct
    }
    return a.fullName.localeCompare(b.fullName)
  })

  return {
    advisors,
    unassignedTotal: unassignedTotal ?? 0,
    unassignedLast30Days: unassignedLast30Days ?? 0,
    measurableSinceISO: CONTACT_RATE_MEASURABLE_SINCE,
  }
}
