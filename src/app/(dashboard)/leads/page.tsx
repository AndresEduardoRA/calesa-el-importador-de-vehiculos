import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader } from '@/components/ui/ui'
import { LeadsViewTabs } from '@/features/leads/components/leads-view-tabs'
import { LeadsListView } from '@/features/leads/components/leads-list-view'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import { OpportunitiesView } from '@/features/oportunidades/components/opportunities-view'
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

  return (
    <div className="section space-y-6">
      <PageHeader
        title="Gestión de Leads"
        subtitle="Gestiona tus prospectos, clientes y oportunidades de venta."
        action={<NewLeadButton />}
      />

      <LeadsViewTabs vista={vista} />

      {vista === 'oportunidades' ? (
        <OpportunitiesView
          profileId={profile.id}
          isAdmin={isAdmin}
          advisorScopeId={advisorScopeId}
          pipelineId={sp.pipeline}
        />
      ) : (
        <LeadsListView
          searchParams={sp}
          profileId={profile.id}
          isAdmin={isAdmin}
          advisorScopeId={advisorScopeId}
        />
      )}
    </div>
  )
}
