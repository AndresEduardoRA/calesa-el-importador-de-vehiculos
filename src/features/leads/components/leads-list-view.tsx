import { Users } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { PaginationBar } from '@/components/ui/pagination'
import {
  LEADS_LIST_PAGE_SIZE,
  type LeadsListResult,
} from '@/features/leads/queries/leads-list'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import type { FilterSearchParams } from '@/lib/filter-params'

/**
 * Vista "lista" de /leads: listado paginado. Es la vista por defecto; la
 * alternativa (`?vista=oportunidades`) la sirve `OpportunitiesView`.
 *
 * El panel de filtros no vive acá sino en la página, que lo comparte con la
 * otra vista; esta solo consume los `searchParams` que ese panel escribe.
 *
 * Recibe la lectura **ya lanzada** en vez de lanzarla: la página arranca esta
 * consulta y la de las opciones del filtro antes de esperar ninguna de las dos,
 * así viajan en paralelo. Si se llamara a `getLeadsList` acá adentro, no
 * empezaría hasta que la página terminara de resolver el panel — un viaje de
 * ida y vuelta de más.
 */
export async function LeadsListView({
  dataPromise,
  searchParams,
  page,
  profileId,
  isAdmin,
}: {
  dataPromise: Promise<LeadsListResult>
  searchParams: FilterSearchParams
  page: number
  profileId: string
  isAdmin: boolean
}) {
  const { leads, total, oppCountMap, creatorNames, tagsByLead } =
    await dataPromise

  if (leads.length === 0) {
    return (
      <EmptyState
        icon={<Users size={32} />}
        title="Sin leads"
        description="Registra tu primer prospecto o cliente para empezar a hacer seguimiento."
        action={<NewLeadButton className="btn btn-copper btn-sm" />}
      />
    )
  }

  return (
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
  )
}
