import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { EmptyState } from '@/components/ui/ui'
import {
  LeadsListClient,
  type LeadFollowUpPreview,
  type LeadQuotePreview,
} from '@/features/leads/components/leads-list'
import type { LeadSafe, LeadTag, FollowUp, Profile } from '@/types/database'
import { RemindersCard } from '../components/reminders-card'

/** Perspectiva ASESOR: leads recientes + mis recordatorios. */
export async function AdvisorDashboard({ profile }: { profile: Profile }) {
  const supabase = await createClient()

  const [leadsRes, remindersRes] = await Promise.all([
    supabase
      .from('leads_safe')
      .select('*')
      .order('last_follow_up_at', { ascending: false, nullsFirst: false })
      .limit(20)
      .returns<LeadSafe[]>(),
    supabase
      .from('follow_ups')
      .select('*')
      .eq('advisor_id', profile.id)
      .eq('is_reminder', true)
      .eq('status', 'pending')
      .is('deleted_at', null)
      .order('reminder_at', { ascending: true })
      .limit(5),
  ])

  const advisorLeads = leadsRes.data ?? []
  const advisorReminders = (remindersRes.data ?? []) as FollowUp[]

  const oppCountMap = new Map<string, number>()
  const followUpsByLead = new Map<string, LeadFollowUpPreview[]>()
  const quotesByLead = new Map<string, LeadQuotePreview[]>()
  const tagsByLead = new Map<string, LeadTag[]>()

  const leadIds = advisorLeads.map((l) => l.id)
  if (leadIds.length > 0) {
    const [oppRes, fuRes, quotesRes, tagsRes, tagAssignRes] = await Promise.all(
      [
        supabase
          .from('opportunities')
          .select('lead_id')
          .in('lead_id', leadIds)
          .eq('status', 'open')
          .is('deleted_at', null),
        supabase
          .from('follow_ups')
          .select('id, lead_id, type, summary, happened_at')
          .in('lead_id', leadIds)
          .is('deleted_at', null)
          .order('happened_at', { ascending: false })
          .returns<LeadFollowUpPreview[]>(),
        supabase
          .from('quotes')
          .select(
            'id, lead_id, created_at, computed_total_usd, computed_total_bob, kind, status, title, vehicle:vehicles(id, name, lot)',
          )
          .in('lead_id', leadIds)
          .order('created_at', { ascending: false })
          .returns<LeadQuotePreview[]>(),
        supabase
          .from('lead_tags')
          .select('*')
          .order('name')
          .returns<LeadTag[]>(),
        supabase
          .from('lead_tag_assignments')
          .select('lead_id, tag_id')
          .in('lead_id', leadIds),
      ],
    )

    for (const row of oppRes.data ?? []) {
      oppCountMap.set(row.lead_id, (oppCountMap.get(row.lead_id) ?? 0) + 1)
    }
    for (const fu of fuRes.data ?? []) {
      const arr = followUpsByLead.get(fu.lead_id) ?? []
      if (arr.length < 3) {
        arr.push(fu)
        followUpsByLead.set(fu.lead_id, arr)
      }
    }
    for (const q of quotesRes.data ?? []) {
      if (!q.lead_id) {
        continue
      }
      const arr = quotesByLead.get(q.lead_id) ?? []
      if (arr.length < 3) {
        arr.push(q)
        quotesByLead.set(q.lead_id, arr)
      }
    }
    const tagMap = new Map<string, LeadTag>(
      (tagsRes.data ?? []).map((t) => [t.id, t]),
    )
    for (const row of tagAssignRes.data ?? []) {
      const tag = tagMap.get(row.tag_id)
      if (!tag) {
        continue
      }
      const arr = tagsByLead.get(row.lead_id) ?? []
      arr.push(tag)
      tagsByLead.set(row.lead_id, arr)
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Leads recientes (col-span-2) */}
      <div className="lg:col-span-2 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold">Leads recientes</h2>
          <Link
            href="/leads"
            className="flex items-center gap-1 text-sm text-(--color-copper) hover:underline"
          >
            Ver todos <ArrowUpRight size={14} />
          </Link>
        </div>
        {advisorLeads.length === 0 ? (
          <EmptyState
            title="Sin leads"
            description="Aún no tienes leads asignados."
          />
        ) : (
          <LeadsListClient
            leads={advisorLeads}
            oppCountMap={oppCountMap}
            followUpsByLead={followUpsByLead}
            quotesByLead={quotesByLead}
            creatorNames={new Map()}
            isAdmin={false}
            currentProfileId={profile.id}
            tagsByLead={tagsByLead}
          />
        )}
      </div>

      {/* Mis recordatorios */}
      <div>
        <RemindersCard reminders={advisorReminders} />
      </div>
    </div>
  )
}
