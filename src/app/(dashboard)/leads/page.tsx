import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { LeadsViewTabs } from '@/features/leads/components/leads-view-tabs'
import { LeadsListView } from '@/features/leads/components/leads-list-view'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import { OpportunitiesView } from '@/features/oportunidades/components/opportunities-view'
import {
  buildLeadFilterGroups,
  LEAD_SORT,
} from '@/features/leads/lib/leads-filter-schema'
import { getLeadFilterOptions } from '@/features/leads/queries/lead-filter-options'
import type { FilterSearchParams } from '@/lib/filter-params'
import type { LeadsView } from '@/features/leads/types'

export const dynamic = 'force-dynamic'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams
  const vista: LeadsView =
    sp.vista === 'oportunidades' ? 'oportunidades' : 'lista'

  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isAdmin = role === 'admin' || role === 'owner'

  // La RLS acota por el rol REAL, así que la simulación de asesor no llega a
  // la BD: hay que acotar acá. Se compara contra admin/owner —y no contra
  // 'advisor'— para que un rol aditivo caiga del lado acotado.
  const advisorScopeId = isAdmin ? null : profile.id

  const filterOptions = await getLeadFilterOptions()

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Gestión de Leads"
        subtitle="Gestiona tus prospectos, clientes y oportunidades de venta."
        action={<NewLeadButton />}
      />

      {/*
        Un solo panel de filtros para las dos vistas: ambas leen el mismo `sp`
        con `parseLeadFilters`, así que el filtro no cambia de forma al
        conmutar y la URL es compartible en cualquiera de las dos.

        El orden solo se ofrece en la lista: el tablero agrupa por etapa y
        ordena fijo por última actividad, así que un `<select>` de orden ahí
        sería un control sin efecto. El valor sigue viajando en la URL y
        reaparece al volver a la lista.
      */}
      <FilterShell
        storageKey="leads"
        searchPlaceholder="Buscar por nombre, teléfono…"
        groups={buildLeadFilterGroups(filterOptions)}
        {...(vista === 'lista' ? { sort: LEAD_SORT } : {})}
        toolbarExtra={<LeadsViewTabs vista={vista} />}
      >
        {vista === 'oportunidades' ? (
          <OpportunitiesView
            searchParams={sp}
            profileId={profile.id}
            isAdmin={isAdmin}
            advisorScopeId={advisorScopeId}
          />
        ) : (
          <LeadsListView
            searchParams={sp}
            profileId={profile.id}
            isAdmin={isAdmin}
            advisorScopeId={advisorScopeId}
          />
        )}
      </FilterShell>
    </div>
  )
}
