import { Users } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  buildLeadFilterGroups,
  LEAD_SORT,
} from '@/features/leads/lib/leads-filter-schema'
import { getLeadFilterOptions } from '@/features/leads/queries/lead-filter-options'
import {
  getLeadsList,
  LEADS_LIST_PAGE_SIZE,
} from '@/features/leads/queries/leads-list'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isAdmin = role === 'admin' || role === 'owner'

  const [
    { leads, total, oppCountMap, creatorNames, tagsByLead },
    filterOptions,
  ] = await Promise.all([
    getLeadsList({ searchParams: sp, page, isAdmin }),
    getLeadFilterOptions(),
  ])

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Gestión de Leads"
        subtitle="Gestiona tus prospectos, clientes y oportunidades de venta."
        action={<NewLeadButton />}
      />

      <FilterShell
        storageKey="leads"
        searchPlaceholder="Buscar por nombre, teléfono…"
        sort={LEAD_SORT}
        groups={buildLeadFilterGroups(filterOptions)}
      >
        {leads.length > 0 ? (
          <>
            <LeadsListClient
              leads={leads}
              oppCountMap={oppCountMap}
              creatorNames={creatorNames}
              isAdmin={isAdmin}
              currentProfileId={profile.id}
              tagsByLead={tagsByLead}
            />
            <PaginationBar
              page={page}
              pageSize={LEADS_LIST_PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/leads"
            />
          </>
        ) : (
          <EmptyState
            icon={<Users size={32} />}
            title="Sin leads"
            description="Registra tu primer prospecto o cliente para empezar a hacer seguimiento."
            action={<NewLeadButton className="btn btn-copper btn-sm" />}
          />
        )}
      </FilterShell>
    </div>
  )
}
