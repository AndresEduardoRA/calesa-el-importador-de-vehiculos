import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { buildLeadsFilters } from '@/features/leads/lib/leads-filters'
import {
  getLeadsList,
  LEADS_LIST_PAGE_SIZE,
} from '@/features/leads/queries/leads-list'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import type { Profile } from '@/types/database'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'

type AdvisorSearchParams = {
  q?: string
  tipo?: string
  origen?: string
  orden?: string
  frio?: string
  etiqueta?: string
  page?: string
}

/** Perspectiva ASESOR: leads recientes + mis recordatorios. */
export async function AdvisorDashboard({
  profile,
  searchParams,
}: {
  profile: Profile
  searchParams: Promise<AdvisorSearchParams>
}) {
  const {
    q,
    tipo,
    origen,
    orden,
    frio,
    etiqueta,
    page: pageParam,
  } = await searchParams
  const sp = { q, tipo, origen, orden, frio, etiqueta, page: pageParam }
  const page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)

  const {
    leads,
    total,
    oppCountMap,
    followUpsByLead,
    quotesByLead,
    myTags,
    tagsByLead,
  } = await getLeadsList({
    q,
    tipo,
    origen,
    orden,
    frio,
    etiqueta,
    page,
    isAdmin: false,
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="font-semibold">Leads recientes</h2>

        <div className="flex flex-wrap items-center gap-3">
          <NewLeadButton />

          <Link
            href="/leads"
            className="flex items-center gap-1 text-sm text-(--color-copper) hover:underline"
          >
            Ver todos
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      <FilterBar extraFilters={buildLeadsFilters(myTags)} />

      {leads.length === 0 ? (
        <EmptyState
          title="Sin leads"
          description="Aún no tienes leads asignados."
        />
      ) : (
        <>
          <LeadsListClient
            leads={leads}
            oppCountMap={oppCountMap}
            followUpsByLead={followUpsByLead}
            quotesByLead={quotesByLead}
            creatorNames={new Map()}
            isAdmin={false}
            currentProfileId={profile.id}
            tagsByLead={tagsByLead}
          />
          <PaginationBar
            page={page}
            pageSize={LEADS_LIST_PAGE_SIZE}
            total={total}
            searchParams={sp}
            basePath="/dashboard"
          />
        </>
      )}
    </div>
  )
}
