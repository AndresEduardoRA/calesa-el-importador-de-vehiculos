import Link from 'next/link'
import { Plus, Users } from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { LEAD_ORIGIN_OPTIONS } from '@/features/leads/lib/lead-origin'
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

      <FilterBar
        extraFilters={[
          {
            param: 'tipo',
            label: 'Tipo',
            options: [
              { value: 'lead', label: 'Lead' },
              { value: 'prospect', label: 'Prospecto' },
              { value: 'client', label: 'Cliente' },
            ],
          },
          {
            param: 'origen',
            label: 'Origen',
            options: LEAD_ORIGIN_OPTIONS.map((o) => ({
              value: o.value,
              label: o.label,
            })),
          },
          {
            param: 'orden',
            label: 'Ordenar por',
            options: [
              { value: 'ultimo_contacto', label: 'Último seguimiento' },
              { value: 'reciente', label: 'Más reciente agregado' },
              { value: 'antiguo', label: 'Más antiguo agregado' },
              { value: 'sin_contacto', label: 'Sin seguimiento (más fríos)' },
              { value: 'numero', label: 'Número de lead' },
            ],
          },
          {
            param: 'frio',
            label: 'Sin seguimiento',
            options: [
              { value: '7', label: '+7 días sin seguimiento' },
              { value: '15', label: '+15 días sin seguimiento' },
              { value: '30', label: '+30 días sin seguimiento' },
            ],
          },
          ...(myTags.length > 0
            ? [
                {
                  param: 'etiqueta',
                  label: 'Etiqueta',
                  options: myTags.map((t) => ({ value: t.id, label: t.name })),
                },
              ]
            : []),
        ]}
      />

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
