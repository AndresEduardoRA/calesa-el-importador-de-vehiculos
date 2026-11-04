import { notFound } from 'next/navigation'
import {
  Phone,
  MessageSquare,
  FileText,
  Target,
  Star,
  UserRound,
  StickyNote,
  Info,
  Settings2,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { withReturnTo } from '@/lib/return-to'
import { Card, LeadTypeBadge } from '@/components/ui/ui'
import { BackLink } from '@/components/ui/back-link'
import { MarkVisited } from '@/components/ui/mark-visited'
import { FilterBar } from '@/components/ui/filter-bar'
import { PaginationBar } from '@/components/ui/pagination'
import { AccordionSection } from '@/components/ui/accordion-section'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { LeadOriginBadge } from '@/features/leads/components/lead-origin-badge'
import {
  ShareManager,
  OpportunitiesPanel,
  VehicleInterestsPanel,
  TransferOwnershipButton,
  LeadPortalAccessPanel,
} from '@/features/leads/components/lead-detail'
import {
  LeadContactCard,
  LeadPersonalData,
  LeadNotes,
  LeadMeta,
  FollowUpsCard,
  LinkedVehiclesCard,
  QuoteHistoryCard,
} from '@/features/leads/components/lead-detail-sections'
import {
  addFollowUp,
  updateFollowUp,
  shareLead,
  unshareLead,
  createOpportunity,
  changeOpportunityState,
  addVehicleInterest,
  removeVehicleInterest,
  transferLeadOwnership,
  grantLeadPortalAccess,
  revokeLeadPortalAccess,
} from '@/features/leads/actions'
import { getLeadDetail } from '@/features/leads/queries/lead-detail'
import {
  getLeadFollowUps,
  LEAD_FOLLOW_UPS_PAGE_SIZE,
} from '@/features/leads/queries/lead-follow-ups'
import {
  getLeadQuoteHistory,
  LEAD_QUOTE_HISTORY_PAGE_SIZE,
} from '@/features/leads/queries/lead-quote-history'
import { getQuoteDisplaySettings } from '@/features/cotizaciones/queries/quotes-list'
import { LeadTagsPanel } from '@/features/leads/components/lead-tags-panel'
import { EditLeadButton } from '@/features/leads/components/edit-lead-button'
import { LeadFavoriteButton } from '@/features/leads/components/lead-favorite-button'
import { LeadStrikethroughButton } from '@/features/leads/components/lead-strikethrough-button'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'

export const dynamic = 'force-dynamic'

export default async function LeadDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  // Además de la búsqueda/paginación por sección, la URL guarda el tab activo
  // y la cotización abierta (`tab`, `cot`, `cottab`, `cothist`): los links de
  // paginación arrastran todo lo que venga en `searchParams`, así que paginar
  // no pierde el tab.
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const { id } = await params
  const sp = await searchParams
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isAdmin = role === 'admin' || role === 'owner'
  // Ver `getOwnedLeadIds`: la RLS acota por el rol REAL, la simulación no.
  // isAdmin (perspectiva) sigue gobernando el ÁMBITO DE LECTURA únicamente —
  // desde 20260905000000_lead_write_scope.sql ya no da bypass de ESCRITURA en
  // ningún camino (salvo transfer_lead_ownership(), que mira el rol REAL:
  // ver isRealOwner más abajo).
  const advisorScopeId = isAdmin ? null : profile.id
  // Rol REAL (no la perspectiva): único bypass de escritura que sobrevive.
  const isRealOwner = profile.role === 'owner'

  const pageSeg = Math.max(1, parseInt(sp.page_seg ?? '1', 10) || 1)
  const pageCot = Math.max(1, parseInt(sp.page_cot ?? '1', 10) || 1)

  const [detail, followUpsResult, quoteHistoryResult, displaySettings] =
    await Promise.all([
      getLeadDetail({
        id,
        profileId: profile.id,
        isRealOwner,
        advisorScopeId,
      }),
      getLeadFollowUps({ leadId: id, page: pageSeg, q: sp.q_seg }),
      getLeadQuoteHistory({ leadId: id, page: pageCot, q: sp.q_cot }),
      getQuoteDisplaySettings(),
    ])

  // Asesor actual — es quien figura al compartir, no el creador de la cotización.
  const advisor = {
    name: profile.full_name ?? null,
    phone: profile.phone ?? null,
  }

  if (!detail) {
    notFound()
  }

  const {
    lead,
    isAdvisorOwner,
    allPipelines,
    opportunities,
    stages,
    transitions,
    advisors,
    sharedWith,
    profileNamesById,
    transferAdvisors,
    vehicles,
    leadPhones,
    vehicleInterests,
    myTags,
    assignedTagIds,
    portalAccess,
  } = detail

  // LECTURA: si el viewer ve el teléfono (o es admin/owner por perspectiva).
  // No decide nada de escritura — ver canWriteLead más abajo.
  const hasAccess = lead.phone_visible || isAdmin
  // ESCRITURA general (editar datos, agregar seguimiento/etiqueta/interés):
  // mismo predicado que `can_write_lead()` en la base — creador o asesor con
  // acceso vigente. El rol (real o simulado) no entra: admin/owner NO tienen
  // bypass acá, ni aunque abran la página sin simular nada.
  const canWriteLead = lead.phone_visible || profile.id === lead.created_by
  // Compartir: solo el dueño real del lead (is_lead_owner en la base). Ni
  // admin ni el owner del sistema tienen bypass — mismo criterio que
  // share_lead()/unshare_lead().
  const canShare = isAdvisorOwner
  // Transferir: dueño real del lead, o el owner del sistema (rol REAL, no la
  // perspectiva) — es la única escritura de lead ajeno que sobrevive, y sigue
  // ahí a propósito para no romper `/configuracion/equipo` → reassign_advisor().
  // `&& canWriteLead` cierra el bypass que todavía tiene `owner` en el RPC
  // `transfer_lead_ownership()` sobre un lead ajeno (ver docs/DECISIONES.md,
  // 2026-09-06): no cambia nada para `isAdvisorOwner`, que ya implica
  // `canWriteLead`.
  const canTransfer = (isAdvisorOwner || isRealOwner) && canWriteLead
  // Portal del cliente: mismo predicado que exige `grant/revoke_lead_portal_access()`
  // en la base (asesor con `lead_advisors` vigente o `created_by`, más el
  // bypass de admin/owner por ROL REAL) — reusa las dos señales que ya
  // existen en esta página en vez de reimplementar un tercer chequeo.
  const canManagePortalAccess =
    canWriteLead || profile.role === 'admin' || profile.role === 'owner'
  const canManageActions = canTransfer || canShare || canManagePortalAccess

  // Build "Nueva cotización" URL pre-selecting this lead
  const newQuoteParams = new URLSearchParams({
    lead_id: id,
    lead_name: lead.full_name,
  })
  // Al terminar de cotizar, el asesor vuelve a esta ficha y a la tab desde la
  // que salió, en vez de aterrizar en el listado global de cotizaciones.
  const newQuoteHref = withReturnTo(
    `/cotizaciones/nuevo?${newQuoteParams.toString()}`,
    `/leads/${id}?tab=cotizaciones`,
  )
  const buildUpdateFollowUpAction = (followUpId: string) =>
    updateFollowUp.bind(null, id, followUpId)

  const tabs: DetailTabItem[] = [
    {
      key: 'actividad',
      label: 'Actividad',
      icon: <MessageSquare size={15} />,
      count: followUpsResult.total,
      content: (
        <div className="space-y-4">
          <FilterBar
            placeholder="Buscar seguimiento…"
            searchParam="q_seg"
            pageParam="page_seg"
          />
          <FollowUpsCard
            followUps={followUpsResult.items}
            canWriteLead={canWriteLead}
            profileId={profile.id}
            isAdvisorOwner={isAdvisorOwner}
            onAddFollowUp={addFollowUp.bind(null, id)}
            buildUpdateAction={buildUpdateFollowUpAction}
          />
          <PaginationBar
            page={pageSeg}
            pageSize={LEAD_FOLLOW_UPS_PAGE_SIZE}
            total={followUpsResult.total}
            searchParams={sp}
            basePath={`/leads/${id}`}
            pageParam="page_seg"
          />
        </div>
      ),
    },
    {
      key: 'cotizaciones',
      label: 'Cotizaciones',
      icon: <FileText size={15} />,
      count: quoteHistoryResult.total,
      content: (
        <div className="space-y-4">
          <FilterBar
            placeholder="Buscar cotización…"
            searchParam="q_cot"
            pageParam="page_cot"
          />
          <QuoteHistoryCard
            quoteHistory={quoteHistoryResult.items}
            newQuoteHref={newQuoteHref}
            currentUserId={profile.id}
            currentUserRole={role}
            displayDefaults={displaySettings}
            advisor={advisor}
          />
          <PaginationBar
            page={pageCot}
            pageSize={LEAD_QUOTE_HISTORY_PAGE_SIZE}
            total={quoteHistoryResult.total}
            searchParams={sp}
            basePath={`/leads/${id}`}
            pageParam="page_cot"
          />
        </div>
      ),
    },
    {
      key: 'oportunidades',
      label: 'Oportunidades',
      icon: <Target size={15} />,
      count: opportunities.length,
      content: (
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Target size={16} className="text-(--color-copper)" />
            Oportunidades
            {opportunities.length > 0 && (
              <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
                {opportunities.length}
              </span>
            )}
          </h2>
          <OpportunitiesPanel
            leadId={id}
            opportunities={opportunities}
            pipelines={allPipelines}
            stages={stages ?? []}
            transitions={transitions ?? []}
            // Cambiar etapa cuelga de "opportunities: editar", que NO se tocó
            // en el cierre de escritura (sigue admin/owner OR advisor_id de
            // la propia oportunidad) — distinto de crear, que ahora exige
            // can_write_lead(). `&& canWriteLead` es un gate de app más
            // estricto que la base: bloquea a admin/owner sobre un lead
            // ajeno aunque el RPC los dejaría pasar (ver docs/DECISIONES.md,
            // 2026-09-06); no cambia nada para `isAdvisorOwner`.
            canManage={(isAdvisorOwner || isAdmin) && canWriteLead}
            canCreate={canWriteLead}
            onCreateOpportunity={createOpportunity.bind(null, id)}
            onChangeStage={changeOpportunityState.bind(null, id)}
          />
        </Card>
      ),
    },
    {
      key: 'intereses',
      label: 'Intereses',
      icon: <Star size={15} />,
      count: vehicleInterests.length + vehicles.length,
      content: (
        <div className="space-y-6">
          <Card className="p-5">
            <VehicleInterestsPanel
              interests={vehicleInterests ?? []}
              canAdd={canWriteLead}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </Card>
          <LinkedVehiclesCard vehicles={vehicles} />
        </div>
      ),
    },
  ]

  return (
    <div className="section space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <MarkVisited kind="lead" id={id} />
        <BackLink href="/leads" label="Leads" />
        <NewLeadButton canManageOrigins={isAdmin} />
      </div>

      {/* Cabecera fija: identidad + acciones principales */}
      <div className="sticky card top-20 z-20 px-4 py-4 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <LeadTypeBadge type={lead.type} />
              <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                #{lead.creator_seq}
              </span>
              {lead.origin && (
                <LeadOriginBadge
                  origin={lead.origin}
                  label={lead.origin_label}
                  color={lead.origin_color}
                  iconName={lead.origin_icon_name}
                />
              )}
            </div>
            <h1 className="truncate text-2xl font-bold leading-tight sm:text-3xl">
              {lead.full_name}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LeadFavoriteButton
              leadId={id}
              initialFavorite={lead.is_favorite_by_me}
            />
            <LeadStrikethroughButton
              leadId={id}
              initialStruck={lead.is_struck_by_me}
            />
            {leadPhones?.full_access && (
              <a
                href={`https://wa.me/${leadPhones.primary.replace(/\D/g, '')}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-copper"
              >
                <Phone size={14} /> Contactar
              </a>
            )}
            {canWriteLead && (
              <EditLeadButton
                leadId={id}
                initial={lead}
                initialPhones={leadPhones?.aux ?? []}
                initialPrimaryPhone={leadPhones?.primary ?? null}
                isCreator={profile.id === lead.created_by}
                canManageOrigins={isAdmin}
              />
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna principal: contenido voluminoso en tabs */}
        <div className="min-w-0 lg:col-span-2">
          <DetailTabs tabs={tabs} ariaLabel="Detalle del lead" urlParam="tab" />
        </div>

        {/* Columna lateral: ficha resumida */}
        <div className="space-y-4">
          <LeadContactCard
            leadPhones={leadPhones}
            fallbackPhone={lead.primary_phone}
            hasAccess={hasAccess}
          />

          {canWriteLead && (
            <Card className="p-5">
              <LeadTagsPanel
                leadId={id}
                myTags={myTags}
                assignedTagIds={assignedTagIds}
              />
            </Card>
          )}

          {(lead.age ||
            lead.gender ||
            lead.city ||
            lead.country ||
            lead.address) && (
            <AccordionSection
              title="Datos personales"
              icon={<UserRound size={16} className="text-(--color-copper)" />}
            >
              <LeadPersonalData lead={lead} />
            </AccordionSection>
          )}

          {lead.notes && (
            <AccordionSection
              title="Notas"
              icon={<StickyNote size={16} className="text-(--color-copper)" />}
            >
              <LeadNotes lead={lead} />
            </AccordionSection>
          )}

          <AccordionSection
            title="Metadatos"
            icon={<Info size={16} className="text-(--color-copper)" />}
          >
            <LeadMeta
              lead={lead}
              isAdmin={isAdmin}
              profileId={profile.id}
              profileNamesById={profileNamesById}
            />
          </AccordionSection>

          {canManageActions && (
            <AccordionSection
              title="Acciones"
              icon={<Settings2 size={16} className="text-(--color-copper)" />}
            >
              <div className="space-y-4">
                {canTransfer && (
                  <TransferOwnershipButton
                    advisors={transferAdvisors}
                    onTransfer={transferLeadOwnership.bind(null, id)}
                  />
                )}
                {canShare && (
                  <ShareManager
                    advisors={advisors}
                    sharedWith={sharedWith}
                    onShare={shareLead.bind(null, id)}
                    onUnshare={unshareLead.bind(null, id)}
                  />
                )}
                {canManagePortalAccess && (
                  <LeadPortalAccessPanel
                    status={portalAccess}
                    onGrant={grantLeadPortalAccess.bind(null, id)}
                    onRevoke={revokeLeadPortalAccess.bind(null, id)}
                  />
                )}
              </div>
            </AccordionSection>
          )}
        </div>
      </div>
    </div>
  )
}
