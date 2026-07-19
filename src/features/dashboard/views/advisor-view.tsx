import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import type { Profile } from '@/types/database'
import { RemindersCard } from '../components/reminders-card'
import { getAdvisorDashboardData } from '../queries/advisor-dashboard'

/** Perspectiva ASESOR: leads recientes + mis recordatorios. */
export async function AdvisorDashboard({ profile }: { profile: Profile }) {
  const {
    advisorLeads,
    advisorReminders,
    oppCountMap,
    followUpsByLead,
    quotesByLead,
    tagsByLead,
  } = await getAdvisorDashboardData(profile.id)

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
