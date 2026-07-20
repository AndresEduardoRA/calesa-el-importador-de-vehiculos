import { notFound } from 'next/navigation'
import Link from 'next/link'
import {
  Share2,
  KeyRound,
  Target,
  FileText,
  ArrowRightLeft,
} from 'lucide-react'
import { requireProfile } from '@/features/auth/lib/auth'
import { getPerspective } from '@/lib/layout/perspective'
import { Card, PageHeader, BackLink } from '@/components/ui/ui'
import {
  ShareManager,
  PortalPassword,
  OpportunitiesPanel,
  VehicleInterestsPanel,
  TransferOwnershipButton,
} from '@/features/leads/components/lead-detail'
import {
  LeadInfoCard,
  FollowUpsCard,
  LinkedVehiclesCard,
  QuoteHistoryCard,
} from '@/features/leads/components/lead-detail-sections'
import {
  addFollowUp,
  updateFollowUp,
  shareLead,
  unshareLead,
  acquireInactiveLead,
  rotatePortalPassword,
  createOpportunity,
  changeOpportunityState,
  addVehicleInterest,
  removeVehicleInterest,
  transferLeadOwnership,
} from '@/features/leads/actions'
import { getLeadDetail } from '@/features/leads/queries/lead-detail'
import { LeadTagsPanel } from '@/features/leads/components/lead-tags-panel'
import { NewLeadButton } from '@/features/leads/components/new-lead-button'
import { EditLeadButton } from '@/features/leads/components/edit-lead-button'

export const dynamic = 'force-dynamic'

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const profile = await requireProfile()
  const { role } = await getPerspective()
  const isAdmin = role === 'admin' || role === 'owner'

  const detail = await getLeadDetail({
    id,
    profileId: profile.id,
    role,
    isAdmin,
  })

  if (!detail) {
    notFound()
  }

  const {
    lead,
    isAdvisorOwner,
    allPipelines,
    followUps,
    opportunities,
    stages,
    transitions,
    advisors,
    sharedWith,
    profileNamesById,
    transferAdvisors,
    vehicles,
    leadPhones,
    quoteHistory,
    vehicleInterests,
    myTags,
    assignedTagIds,
  } = detail

  const hasAccess = lead.phone_visible || isAdmin
  const canShare = isAdmin || isAdvisorOwner
  const canTransfer = isAdmin || isAdvisorOwner

  // Build "Nueva cotización" URL pre-selecting this lead
  const newQuoteParams = new URLSearchParams({
    lead_id: id,
    lead_name: lead.full_name,
  })
  const newQuoteHref = `/cotizaciones/nuevo?${newQuoteParams.toString()}`
  const buildUpdateFollowUpAction = (followUpId: string) =>
    updateFollowUp.bind(null, id, followUpId)

  return (
    <div className="space-y-6">
      <BackLink href="/leads" label="Leads" />

      <PageHeader
        kicker={lead.type === 'client' ? 'Cliente' : 'Prospecto'}
        title={lead.full_name}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/cotizaciones/nuevo?${newQuoteParams.toString()}`}
              className="btn btn-copper btn-sm"
            >
              <FileText size={14} /> Nueva cotización
            </Link>
            <NewLeadButton className="btn btn-ghost btn-sm" />
            <EditLeadButton
              leadId={id}
              initial={lead}
              initialPhones={leadPhones?.aux ?? []}
              initialPrimaryPhone={leadPhones?.primary ?? null}
              isCreator={profile.id === lead.created_by}
            />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Seguimiento — primera sección, protagonista */}
          <FollowUpsCard
            followUps={followUps}
            hasAccess={hasAccess}
            profileId={profile.id}
            isAdvisorOwner={isAdvisorOwner}
            isAdmin={isAdmin}
            onAddFollowUp={addFollowUp.bind(null, id)}
            buildUpdateAction={buildUpdateFollowUpAction}
          />

          {/* Oportunidades */}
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
              canManage={isAdvisorOwner || isAdmin}
              onCreateOpportunity={createOpportunity.bind(null, id)}
              onChangeStage={changeOpportunityState.bind(null, id)}
            />
          </Card>

          {/* Vehículos vinculados */}
          <LinkedVehiclesCard vehicles={vehicles} />

          {/* Vehículos de interés */}
          <Card className="p-5">
            <VehicleInterestsPanel
              interests={vehicleInterests ?? []}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </Card>

          {/* Ventas */}
          {/* {(sales.length > 0 || isAdmin) && (
            <Card className="p-5">
              <LeadSalesPanel
                leadId={id}
                leadName={lead.full_name}
                sales={sales}
                advisors={saleAdvisors ?? []}
                canManage={isAdmin}
              />
            </Card>
          )} */}

          {/* Quote history */}
          <QuoteHistoryCard
            quoteHistory={quoteHistory}
            newQuoteHref={newQuoteHref}
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Info del lead */}
          <LeadInfoCard
            lead={lead}
            leadPhones={leadPhones}
            isAdmin={isAdmin}
            profileId={profile.id}
            profileNamesById={profileNamesById}
            hasAccess={hasAccess}
            onAcquire={acquireInactiveLead.bind(null, id)}
          />

          {/* Mis etiquetas */}
          {hasAccess && (
            <Card className="p-5">
              <LeadTagsPanel
                leadId={id}
                myTags={myTags}
                assignedTagIds={assignedTagIds}
              />
            </Card>
          )}

          {/* Transferir propiedad */}
          {canTransfer && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <ArrowRightLeft size={16} className="text-(--color-copper)" />
                Transferencia
              </h2>
              <TransferOwnershipButton
                advisors={transferAdvisors}
                onTransfer={transferLeadOwnership.bind(null, id)}
              />
            </Card>
          )}

          {canShare && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Share2 size={16} className="text-(--color-copper)" />
                Compartir acceso
              </h2>
              <ShareManager
                advisors={advisors}
                sharedWith={sharedWith}
                onShare={shareLead.bind(null, id)}
                onUnshare={unshareLead.bind(null, id)}
              />
            </Card>
          )}

          {hasAccess && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <KeyRound size={16} className="text-(--color-copper)" />
                Portal del cliente
              </h2>
              <PortalPassword
                onRotate={rotatePortalPassword.bind(null, id)}
                leadPhone={leadPhones?.primary ?? lead.primary_phone ?? ''}
                leadName={lead.full_name}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
