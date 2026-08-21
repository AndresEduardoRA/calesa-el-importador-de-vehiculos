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
import { getLeadsList } from '@/features/leads/queries/leads-list'
import { getPipelines } from '@/features/oportunidades/queries/pipeline-board'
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
  const page = Math.max(1, parseInt(sp.page ?? '1', 10) || 1)

  // Independientes entre sí: en serie agregaban un viaje de ida y vuelta.
  const [profile, { role }] = await Promise.all([
    requireProfile(),
    getPerspective(),
  ])
  const isAdmin = role === 'admin' || role === 'owner'

  // La RLS acota por el rol REAL, así que la simulación de asesor no llega a
  // la BD: hay que acotar acá. Se compara contra admin/owner —y no contra
  // 'advisor'— para que un rol aditivo caiga del lado acotado.
  const advisorScopeId = isAdmin ? null : profile.id

  // Las lecturas se LANZAN acá, antes de esperar ninguna, y bajan como promesas
  // ya en vuelo. El panel necesita sus opciones para renderizarse, pero el
  // contenido de la vista no depende de ellas: si cada vista pidiera lo suyo
  // recién al renderizarse, no arrancaría hasta que el panel estuviera
  // resuelto —React solo renderiza los hijos de un Server Component cuando ese
  // componente ya devolvió—, y sería un viaje de ida y vuelta de más.
  const filterOptionsPromise = getLeadFilterOptions()

  const content =
    vista === 'oportunidades' ? (
      <OpportunitiesView
        pipelinesPromise={getPipelines(profile.id)}
        searchParams={sp}
        profileId={profile.id}
        isAdmin={isAdmin}
        advisorScopeId={advisorScopeId}
      />
    ) : (
      <LeadsListView
        dataPromise={getLeadsList({
          searchParams: sp,
          page,
          isAdmin,
          advisorScopeId,
        })}
        searchParams={sp}
        page={page}
        profileId={profile.id}
        isAdmin={isAdmin}
      />
    )

  const filterOptions = await filterOptionsPromise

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
        searchPlaceholder="Buscar por nombre, ciudad o número…"
        groups={buildLeadFilterGroups(filterOptions)}
        {...(vista === 'lista' ? { sort: LEAD_SORT } : {})}
        toolbarExtra={<LeadsViewTabs vista={vista} />}
      >
        {content}
      </FilterShell>
    </div>
  )
}
