import Link from 'next/link'
import { Plus, Users } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { buildLeadsFilters } from '@/features/leads/lib/leads-filters'
import {
  getLeadsList,
  LEADS_LIST_PAGE_SIZE,
} from '@/features/leads/queries/leads-list'
import { LeadsListClient } from '@/features/leads/components/leads-list'

export const dynamic = 'force-dynamic'

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    estado?: string
    tipo?: string
    origen?: string
    orden?: string
    frio?: string
    etiqueta?: string
    page?: string
  }>
}) {
  const {
    q,
    estado,
    tipo,
    origen,
    orden,
    frio,
    etiqueta,
    page: pageParam,
  } = await searchParams
  const sp = { q, estado, tipo, origen, orden, frio, etiqueta, page: pageParam }
  const page = Math.max(1, parseInt(pageParam ?? '1', 10) || 1)

  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isAdmin = role === 'admin' || role === 'owner'

  const {
    leads,
    total,
    oppCountMap,
    followUpsByLead,
    quotesByLead,
    creatorNames,
    myTags,
    tagsByLead,
  } = await getLeadsList({
    q,
    estado,
    tipo,
    origen,
    orden,
    frio,
    etiqueta,
    page,
    isAdmin,
  })

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Cartera"
        title="Leads"
        subtitle="Prospectos y clientes. El teléfono se muestra solo si tienes acceso al lead."
        action={
          <Link href="/leads/nuevo" className="btn btn-copper btn-sm">
            <Plus size={15} /> Nuevo lead
          </Link>
        }
      />

      <FilterBar extraFilters={buildLeadsFilters(myTags)} />

      {leads.length > 0 ? (
        <>
          <LeadsListClient
            leads={leads}
            oppCountMap={oppCountMap}
            followUpsByLead={followUpsByLead}
            quotesByLead={quotesByLead}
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
          action={
            <Link href="/leads/nuevo" className="btn btn-copper btn-sm">
              <Plus size={15} /> Nuevo lead
            </Link>
          }
        />
      )}
    </div>
  )
}
