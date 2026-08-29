import { Users } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import type { LeadsListResult } from '@/features/leads/queries/leads-list'
import { LeadsListClient } from '@/features/leads/components/leads-list'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import type { FilterSearchParams } from '@/lib/filter-params'

/**
 * Vista "lista" de /leads: listado de carga progresiva. Es la vista por
 * defecto; la alternativa (`?vista=oportunidades`) la sirve `OpportunitiesView`.
 *
 * El panel de filtros no vive acá sino en la página, que lo comparte con la
 * otra vista; esta solo consume los `searchParams` que ese panel escribe.
 *
 * Recibe la lectura **ya lanzada** en vez de lanzarla: la página arranca esta
 * consulta y la de las opciones del filtro antes de esperar ninguna de las dos,
 * así viajan en paralelo. Si se llamara a `getLeadsList` acá adentro, no
 * empezaría hasta que la página terminara de resolver el panel — un viaje de
 * ida y vuelta de más.
 *
 * Solo sirve el **primer lote**: los siguientes los pide `LeadsListClient` al
 * acercarse el usuario al final, vía `loadMoreLeads`. Por eso ya no hay
 * `PaginationBar` ni `?page=` en la URL de esta vista.
 */
export async function LeadsListView({
  dataPromise,
  searchParams,
  profileId,
  isAdmin,
  canManageOrigins = false,
}: {
  dataPromise: Promise<LeadsListResult>
  searchParams: FilterSearchParams
  profileId: string
  isAdmin: boolean
  canManageOrigins?: boolean
}) {
  const {
    leads,
    total,
    hasMore,
    oppCountMap,
    latestQuoteAmountMap,
    creatorNames,
    tagsByLead,
  } = await dataPromise

  if (leads.length === 0) {
    return (
      <EmptyState
        icon={<Users size={32} />}
        title="Sin leads"
        description="Registra tu primer prospecto o cliente para empezar a hacer seguimiento."
        action={
          <NewLeadButton
            className="btn btn-copper btn-sm"
            canManageOrigins={canManageOrigins}
          />
        }
      />
    )
  }

  return (
    <LeadsListClient
      initialLeads={leads}
      initialTotal={total}
      initialHasMore={hasMore}
      initialOppCounts={oppCountMap}
      initialLastQuoteAmounts={latestQuoteAmountMap}
      initialCreatorNames={creatorNames}
      initialTagsByLead={tagsByLead}
      searchParams={searchParams}
      isAdmin={isAdmin}
      currentProfileId={profileId}
    />
  )
}
