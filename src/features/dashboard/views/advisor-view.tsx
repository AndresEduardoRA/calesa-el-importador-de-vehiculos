import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import type { Profile } from '@/types/database'
import { getAdvisorDashboardData } from '../queries/advisor-dashboard'

/** Perspectiva ASESOR: leads recientes + mis recordatorios. */
export async function AdvisorDashboard({ profile }: { profile: Profile }) {
  const {
    advisorLeads,
    oppCountMap,
    followUpsByLead,
    quotesByLead,
    tagsByLead,
  } = await getAdvisorDashboardData()

  return (
    <div className="space-y-6">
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
  )
}
