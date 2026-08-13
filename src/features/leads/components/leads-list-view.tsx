import { Users } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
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

/**
 * Vista "lista" de /leads: panel de filtros + listado paginado. Es la vista
 * por defecto; la alternativa (`?vista=oportunidades`) la sirve
 * `OpportunitiesView`.
 */
export async function LeadsListView({
  searchParams,
  profileId,
  isAdmin,
  advisorScopeId,
}: {
  searchParams: FilterSearchParams
  profileId: string
  isAdmin: boolean
  /** Id del asesor al que acotar el listado, o `null` (admin/owner). */
  advisorScopeId: string | null
}) {
  const page = Math.max(1, parseInt(searchParams.page ?? '1', 10) || 1)

  const [
    { leads, total, oppCountMap, creatorNames, tagsByLead },
    filterOptions,
  ] = await Promise.all([
    getLeadsList({ searchParams, page, isAdmin, advisorScopeId }),
    getLeadFilterOptions(),
  ])

  return (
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
            currentProfileId={profileId}
            tagsByLead={tagsByLead}
          />
          <PaginationBar
            page={page}
            pageSize={LEADS_LIST_PAGE_SIZE}
            total={total}
            searchParams={searchParams}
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
  )
}
