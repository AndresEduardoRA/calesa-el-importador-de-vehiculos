import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Pencil,
  MessageSquare,
  Car,
  Share2,
  KeyRound,
  Phone,
  Target,
  Plus,
  UserRound,
  FileText,
  ArrowRightLeft,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import {
  Card,
  PageHeader,
  BackLink,
  LeadTypeBadge,
} from "@/components/ui/ui";
import {
  AddFollowUp,
  EditFollowUpButton,
  ShareManager,
  PortalPassword,
  AcquireButton,
  OpportunitiesPanel,
  VehicleInterestsPanel,
  TransferOwnershipButton,
} from "@/features/leads/components/lead-detail-parts";
import {
  addFollowUp,
  // deleteFollowUp,
  updateFollowUp,
  shareLead,
  unshareLead,
  acquireInactiveLead,
  rotatePortalPassword,
  createOpportunity,
  changeOpportunityState,
  deleteOpportunity,
  addVehicleInterest,
  removeVehicleInterest,
  getMyLeadTags,
  getLeadTagAssignments,
  transferLeadOwnership,
} from "../../../../features/leads/actions";
import { LeadTagsPanel } from "@/features/leads/components/lead-tags-panel";
import {
  fmtDateTime,
  fmtUsd,
  fmtBob,
  relativeTime,
  followUpTypeLabel,
} from "@/lib/utils";
import { LeadOriginBadge } from "@/features/leads/components/lead-origin-badge";
import { LeadSalesPanel } from "@/features/leads/components/lead-sales-panel";
import type {
  LeadSafe,
  LeadPhones,
  FollowUp,
  LeadAdvisor,
  Profile,
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireProfile();
  const { role } = await getPerspective();
  const supabase = await createClient();
  const isAdmin = role === "admin" || role === "owner";

  const { data: lead } = await supabase
    .from("leads_safe")
    .select("*")
    .eq("id", id)
    .maybeSingle<LeadSafe>();

  if (!lead) notFound();

  const hasAccess = lead.phone_visible || isAdmin;

  let isAdvisorOwner = false;
  if (role === "advisor") {
    const { data: ownerRow } = await supabase
      .from("lead_advisors")
      .select("id")
      .eq("lead_id", id)
      .eq("advisor_id", profile.id)
      .eq("access_type", "owner")
      .is("revoked_at", null)
      .maybeSingle();
    isAdvisorOwner = !!ownerRow;
  }
  const canShare = isAdmin || isAdvisorOwner;
  const canTransfer = isAdmin || isAdvisorOwner;

  type OppWithPipelineStage = Opportunity & {
    pipeline: { id: string; name: string } | null;
    stage: {
      id: string;
      name: string;
      color: string;
      is_won: boolean;
      is_lost: boolean;
    } | null;
  };

  const [{ data: pipelines }, { data: followUps }, { data: oppsRaw }] =
    await Promise.all([
      supabase
        .from("pipelines")
        .select("id, name, is_default")
        .eq("owner_id", profile?.id)
        .order("is_default", { ascending: false })
        .order("name")
        .returns<Pick<Pipeline, "id" | "name" | "is_default">[]>(),
      supabase
        .from("follow_ups")
        .select("*")
        .eq("lead_id", id)
        .is("deleted_at", null)
        .order("happened_at", { ascending: false })
        .returns<FollowUp[]>(),
      supabase
        .from("opportunities")
        .select(
          "*, pipeline:pipelines(id, name), stage:pipeline_stages(id, name, color, is_won, is_lost)",
        )
        .eq("lead_id", id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .returns<OppWithPipelineStage[]>(),
    ]);

  const allPipelines = (pipelines ?? []) as Pick<
    Pipeline,
    "id" | "name" | "is_default"
  >[];
  const opportunities = oppsRaw ?? [];

  // Fetch stages+transitions for all pipelines referenced by opportunities
  const pipelineIds = [...new Set(opportunities.map((o) => o.pipeline_id))];
  const allPipelineIds = [
    ...new Set([...pipelineIds, ...allPipelines.map((p) => p.id)]),
  ];

  const [{ data: stages }, { data: transitions }] =
    allPipelineIds.length > 0
      ? await Promise.all([
          supabase
            .from("pipeline_stages")
            .select("*")
            .in("pipeline_id", allPipelineIds)
            .order("sort_order")
            .returns<PipelineStage[]>(),
          supabase
            .from("pipeline_transitions")
            .select("*")
            .in("pipeline_id", allPipelineIds)
            .returns<PipelineTransition[]>(),
        ])
      : [{ data: [] }, { data: [] }];

  let advisors: Pick<Profile, "id" | "full_name">[] = [];
  let sharedWith: { advisor_id: string; name: string }[] = [];
  let profileNamesById: Map<string, string> = new Map();
  let transferAdvisors: Pick<Profile, "id" | "full_name">[] = [];
  if (canShare) {
    const [{ data: profs }, { data: la }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name")
        .eq("is_active", true)
        .eq("is_blocked", false)
        .order("full_name")
        .returns<Pick<Profile, "id" | "full_name">[]>(),
      supabase
        .from("lead_advisors")
        .select("*")
        .eq("lead_id", id)
        .is("revoked_at", null)
        .returns<LeadAdvisor[]>(),
    ]);
    const allActive = la ?? [];
    profileNamesById = new Map((profs ?? []).map((p) => [p.id, p.full_name]));
    sharedWith = allActive
      .filter((row) => row.access_type === "shared")
      .map((row) => ({
        advisor_id: row.advisor_id,
        name: profileNamesById.get(row.advisor_id) ?? "Asesor",
      }));
    const activeIds = new Set(allActive.map((row) => row.advisor_id));
    advisors = (profs ?? []).filter((p) => !activeIds.has(p.id));

    // Para transferir: todos los activos no bloqueados excepto el dueño actual
    const ownerRow = allActive.find((row) => row.access_type === "owner");
    const currentOwnerId = ownerRow?.advisor_id ?? lead.created_by;
    transferAdvisors = (profs ?? []).filter((p) => p.id !== currentOwnerId);
  }

  const [
    { data: vehicles },
    { data: phonesRaw },
    { data: quoteHistory },
    { data: vehicleInterests },
    myTags,
    assignedTagIds,
    { data: salesRaw },
    { data: saleAdvisors },
  ] = await Promise.all([
    supabase
      .from("vehicles")
      .select("id, name, lot, image_url")
      .eq("current_lead_id", id)
      .is("deleted_at", null),
    supabase.rpc("get_lead_phones", { p_lead_id: id }),
    supabase
      .from("quotes")
      .select(
        "id, created_at, computed_total_usd_blue, computed_total_bob, kind, status, title, vehicle:vehicles(id, name, lot), creator:profiles!quotes_created_by_fkey(full_name)",
      )
      .eq("lead_id", id)
      .order("created_at", { ascending: false })
      .limit(10),
    supabase
      .from("vehicle_interests")
      .select(
        "id, vehicle_id, is_active, note, created_at, vehicle:vehicles(id, name, lot, image_url, source_url)",
      )
      .eq("lead_id", id)
      .eq("is_active", true)
      .order("created_at", { ascending: false }),
    getMyLeadTags(),
    getLeadTagAssignments(id),
    supabase
      .from("sales")
      .select(
        "id, sale_date, sale_price_usd, sale_price_bob, vehicle:vehicles(id, name, lot), advisor:profiles!sales_advisor_id_fkey(full_name)",
      )
      .eq("lead_id", id)
      .is("deleted_at", null)
      .order("sale_date", { ascending: false }),
    isAdmin
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .eq("is_active", true)
          .eq("is_blocked", false)
          .order("full_name")
          .returns<Pick<Profile, "id" | "full_name">[]>()
      : Promise.resolve({ data: [] as Pick<Profile, "id" | "full_name">[] }),
  ]);
  const leadPhones = phonesRaw as LeadPhones | null;
  const sales = (salesRaw ?? []) as unknown as Array<{
    id: string;
    sale_date: string;
    sale_price_usd: number | null;
    sale_price_bob: number | null;
    vehicle: { id: string; name: string; lot: string } | null;
    advisor: { full_name: string } | null;
  }>;

  // Build "Nueva cotización" URL pre-selecting this lead
  const newQuoteParams = new URLSearchParams({
    lead_id: id,
    lead_name: lead.full_name,
  });

  return (
    <div className="space-y-6">
      <BackLink href="/leads" label="Leads" />

      <PageHeader
        kicker={lead.type === "client" ? "Cliente" : "Prospecto"}
        title={lead.full_name}
        action={
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/cotizaciones/nuevo?${newQuoteParams.toString()}`}
              className="btn btn-copper btn-sm"
            >
              <FileText size={14} /> Nueva cotización
            </Link>
            <Link href="/leads/nuevo" className="btn btn-ghost btn-sm">
              <Plus size={14} /> Nuevo lead
            </Link>
            <Link href={`/leads/${id}/editar`} className="btn btn-ghost btn-sm">
              <Pencil size={14} /> Editar
            </Link>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main column */}
        <div className="space-y-6 lg:col-span-2">
          {/* Seguimiento — primera sección, protagonista */}
          <Card className="p-5">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <MessageSquare size={16} className="text-(--color-copper)" />
                Seguimiento
                {followUps && followUps.length > 0 && (
                  <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
                    {followUps.length}
                  </span>
                )}
              </h2>
              {hasAccess && <AddFollowUp action={addFollowUp.bind(null, id)} />}
            </div>

            {followUps && followUps.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {followUps.map((f) => (
                  <li
                    key={f.id}
                    className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="badge">
                          {followUpTypeLabel[f.type]}
                        </span>
                        <span className="text-xs text-(--color-ink-faint)">
                          {fmtDateTime(f.happened_at)}
                        </span>
                        {f.visibility === "public" && (
                          <span className="text-xs text-(--color-ink-faint)">
                            · Pública
                          </span>
                        )}
                      </div>
                      {(profile.id === f.advisor_id ||
                        isAdvisorOwner ||
                        isAdmin) && (
                        <EditFollowUpButton
                          followUp={f}
                          onUpdate={updateFollowUp.bind(null, id, f.id)}
                        />
                      )}
                    </div>
                    <p className="mt-2 text-sm font-medium">{f.summary}</p>
                    {f.detail && (
                      <p className="mt-1 text-sm text-(--color-ink-soft)">
                        {f.detail}
                      </p>
                    )}
                    {f.is_reminder && f.reminder_at && (
                      <p className="mt-2 text-xs text-(--color-copper)">
                        ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-4 rounded-lg border border-dashed border-(--color-line) py-8 text-center">
                <MessageSquare
                  size={24}
                  className="mx-auto mb-2 text-(--color-ink-faint)"
                />
                <p className="text-sm text-(--color-ink-faint)">
                  Sin contactos registrados.
                </p>
                {hasAccess && (
                  <p className="mt-1 text-xs text-(--color-ink-faint)">
                    Usa el botón &ldquo;Registrar contacto&rdquo; para agregar
                    el primero.
                  </p>
                )}
              </div>
            )}
          </Card>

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
              onDeleteOpportunity={deleteOpportunity.bind(null, id)}
            />
          </Card>

          {/* Vehículos vinculados */}
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <Car size={16} className="text-(--color-copper)" />
              Vehículos vinculados
            </h2>
            {vehicles && vehicles.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {vehicles.map((v) => (
                  <Link
                    key={v.id}
                    href={`/vehiculos/${v.id}`}
                    className="rounded border border-(--color-line) bg-(--color-surface-2) p-3 transition-colors hover:border-(--color-copper)"
                  >
                    <p className="text-xs text-(--color-ink-faint)">
                      Lote {v.lot}
                    </p>
                    <p className="text-sm font-medium">{v.name}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">
                Ningún vehículo vinculado.
              </p>
            )}
          </Card>

          {/* Vehículos de interés */}
          <Card className="p-5">
            <VehicleInterestsPanel
              interests={vehicleInterests ?? []}
              onAdd={addVehicleInterest.bind(null, id)}
              onRemove={removeVehicleInterest.bind(null, id)}
            />
          </Card>

          {/* Ventas */}
          {(sales.length > 0 || isAdmin) && (
            <Card className="p-5">
              <LeadSalesPanel
                leadId={id}
                leadName={lead.full_name}
                sales={sales}
                advisors={saleAdvisors ?? []}
                canManage={isAdmin}
              />
            </Card>
          )}

          {/* Quote history */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <FileText size={16} className="text-(--color-copper)" />
                Cotizaciones
                {quoteHistory && quoteHistory.length > 0 && (
                  <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
                    {quoteHistory.length}
                  </span>
                )}
              </h2>
              <Link
                href={`/cotizaciones/nuevo?${newQuoteParams.toString()}`}
                className="btn btn-ghost btn-sm"
              >
                <Plus size={13} /> Nueva
              </Link>
            </div>
            {quoteHistory && quoteHistory.length > 0 ? (
              <ul className="space-y-2">
                {quoteHistory.map((q) => {
                  type QVehicle = {
                    id: string;
                    name: string;
                    lot: string;
                  } | null;
                  const qv = (
                    Array.isArray(q.vehicle) ? q.vehicle[0] : q.vehicle
                  ) as QVehicle;
                  return (
                    <li
                      key={q.id}
                      className="flex items-center justify-between gap-3 rounded border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {(q.title as string | null) ??
                            qv?.name ??
                            "Sin título"}
                          {q.kind === "final" && (
                            <span className="ml-1.5 badge badge-pine text-[10px]">
                              Final
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-(--color-ink-faint)">
                          {relativeTime(q.created_at as string)}
                          {qv ? ` · ${qv.name}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="text-sm font-semibold">
                          {fmtUsd(q.computed_total_usd_blue as number)}
                        </p>
                        <p className="text-xs text-(--color-ink-soft)">
                          {fmtBob(q.computed_total_bob as number)}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-(--color-ink-faint)">
                Sin cotizaciones para este lead.
              </p>
            )}
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Info del lead */}
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <UserRound size={16} className="text-(--color-copper)" />
              Información
            </h2>
            <div className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">Nombre</span>
                <span className="font-medium text-right">{lead.full_name}</span>
              </div>

              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">Tipo</span>
                <LeadTypeBadge type={lead.type} />
              </div>

              {lead.origin && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-(--color-ink-soft)">Origen</span>
                  <LeadOriginBadge origin={lead.origin} />
                </div>
              )}

              {lead.creator_seq != null && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-(--color-ink-soft)">Número</span>
                  <span className="font-mono">
                    {isAdmin && lead.created_by !== profile.id
                      ? `${profileNamesById.get(lead.created_by) ?? "—"} #${lead.creator_seq}`
                      : `#${lead.creator_seq}`}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-sm">
                <span className="text-(--color-ink-soft)">ID</span>
                <span className="font-mono text-(--color-ink-faint)">
                  {lead.id.slice(0, 8)}
                </span>
              </div>

              <div className="border-t border-(--color-line) pt-3">
                <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft) uppercase tracking-wide">
                  Teléfono
                </p>
                {leadPhones?.full_access ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm">
                      <Phone size={13} className="text-(--color-copper)" />
                      <a
                        href={`https://wa.me/${leadPhones.primary.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tabular font-medium hover:text-(--color-copper) hover:underline"
                      >
                        {leadPhones.primary}
                      </a>
                    </div>
                    {leadPhones.aux.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <Phone size={13} className="text-(--color-copper)" />
                        <a
                          href={`https://wa.me/${p.phone.replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="tabular font-medium hover:text-(--color-copper) hover:underline"
                        >
                          {p.phone}
                        </a>
                        {p.label && (
                          <span className="text-xs text-(--color-ink-faint)">
                            ({p.label})
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="tabular text-sm text-(--color-ink-soft)">
                    {leadPhones?.primary ?? lead.primary_phone ?? "Oculto"}
                  </p>
                )}
              </div>

              {(lead.age ||
                lead.gender ||
                lead.city ||
                lead.country ||
                lead.address) && (
                <div className="border-t border-(--color-line) pt-3 space-y-2">
                  {lead.age && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-(--color-ink-soft)">Edad</span>
                      <span>{lead.age}</span>
                    </div>
                  )}
                  {lead.gender && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-(--color-ink-soft)">Género</span>
                      <span>
                        {{
                          female: "Femenino",
                          male: "Masculino",
                          other: "Otro",
                          unspecified: "Prefiere no decir",
                        }[lead.gender] ?? lead.gender}
                      </span>
                    </div>
                  )}
                  {(lead.city || lead.country) && (
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-(--color-ink-soft)">Ubicación</span>
                      <span>
                        {[lead.city, lead.country].filter(Boolean).join(", ")}
                      </span>
                    </div>
                  )}
                  {lead.address && (
                    <div className="flex items-start justify-between gap-4 text-sm">
                      <span className="text-(--color-ink-soft) shrink-0">
                        Dirección
                      </span>
                      <span className="text-right">{lead.address}</span>
                    </div>
                  )}
                </div>
              )}

              {lead.notes && (
                <div className="border-t border-(--color-line) pt-3">
                  <p className="mb-1 text-xs font-medium text-(--color-ink-soft) uppercase tracking-wide">
                    Notas
                  </p>
                  <p className="text-sm text-(--color-ink-soft)">
                    {lead.notes}
                  </p>
                </div>
              )}

              {!hasAccess && (
                <div className="rounded border border-dashed border-(--color-line-strong) bg-(--color-surface-2) p-3 text-sm text-(--color-ink-soft)">
                  No tienes acceso a este lead.
                  <span className="mt-2 block">
                    <AcquireButton
                      onAcquire={acquireInactiveLead.bind(null, id)}
                    />
                  </span>
                </div>
              )}
            </div>
          </Card>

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
                leadPhone={leadPhones?.primary ?? lead.primary_phone ?? ""}
                leadName={lead.full_name}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
