import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Pencil,
  MessageSquare,
  History,
  Car,
  Share2,
  KeyRound,
  Phone,
  Target,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import {
  Card,
  PageHeader,
  BackLink,
  LeadTypeBadge,
  Field,
} from "@/components/ui";
import {
  AddFollowUp,
  ShareManager,
  PortalPassword,
  AcquireButton,
  OpportunitiesPanel,
} from "@/components/lead-detail-parts";
import {
  addFollowUp,
  shareLead,
  unshareLead,
  acquireInactiveLead,
  rotatePortalPassword,
  createOpportunity,
  changeOpportunityState,
} from "../actions";
import { fmtDateTime, fmtDate, followUpTypeLabel } from "@/lib/utils";
import type {
  LeadSafe,
  LeadPhones,
  StateRow,
  StateTransition,
  FollowUp,
  StateHistory,
  LeadAdvisor,
  Profile,
  Opportunity,
} from "@/types/database";

export const dynamic = "force-dynamic";

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireProfile();
  const supabase = await createClient();
  const isAdmin = profile.role === "admin" || profile.role === "owner";

  const { data: lead } = await supabase
    .from("leads_safe")
    .select("*")
    .eq("id", id)
    .maybeSingle<LeadSafe>();

  if (!lead) notFound();

  const hasAccess = lead.phone_visible || isAdmin;

  // Check if advisor is the owner of this lead (access_type='owner' in lead_advisors).
  let isAdvisorOwner = false;
  if (profile.role === "advisor") {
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

  // States + transitions for leads.
  const [{ data: states }, { data: transitions }] = await Promise.all([
    supabase
      .from("lead_states")
      .select("*")
      .order("sort_order")
      .returns<StateRow[]>(),
    supabase
      .from("lead_state_transitions")
      .select("*")
      .returns<StateTransition[]>(),
  ]);
  const allStates = states ?? [];

  // Follow-ups + history + opportunities (visible per RLS).
  const [{ data: followUps }, { data: history }, { data: oppsRaw }] = await Promise.all([
    supabase
      .from("follow_ups")
      .select("*")
      .eq("lead_id", id)
      .is("deleted_at", null)
      .order("happened_at", { ascending: false })
      .returns<FollowUp[]>(),
    supabase
      .from("lead_state_history")
      .select("*")
      .eq("lead_id", id)
      .order("changed_at", { ascending: false })
      .returns<StateHistory[]>(),
    supabase
      .from("opportunities")
      .select("*")
      .eq("lead_id", id)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<Opportunity[]>(),
  ]);

  const opportunities = (oppsRaw ?? []).map((opp) => {
    const st = opp.current_state_id ? allStates.find((s) => s.id === opp.current_state_id) : null;
    return { ...opp, stateName: st?.name, stateColor: st?.color };
  });

  // Sharing data (canShare = admin/owner OR advisor who owns this lead).
  let advisors: Pick<Profile, "id" | "full_name">[] = [];
  let sharedWith: { advisor_id: string; name: string }[] = [];
  let profileNamesById: Map<string, string> = new Map();
  if (canShare) {
    const [{ data: profs }, { data: la }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name")
        .eq("is_active", true)
        .order("full_name")
        .returns<Pick<Profile, "id" | "full_name">[]>(),
      // Fetch ALL active lead_advisors rows (owner + shared) so we can exclude
      // every advisor with any active access from the picker candidates.
      supabase
        .from("lead_advisors")
        .select("*")
        .eq("lead_id", id)
        .is("revoked_at", null)
        .returns<LeadAdvisor[]>(),
    ]);
    const allActive = la ?? [];
    profileNamesById = new Map((profs ?? []).map((p) => [p.id, p.full_name]));
    // Only access_type='shared' rows are shown in the revoke list.
    sharedWith = allActive
      .filter((row) => row.access_type === "shared")
      .map((row) => ({
        advisor_id: row.advisor_id,
        name: profileNamesById.get(row.advisor_id) ?? "Asesor",
      }));
    // Pre-filter candidates: exclude every advisor with any active access record.
    const activeIds = new Set(allActive.map((row) => row.advisor_id));
    advisors = (profs ?? []).filter((p) => !activeIds.has(p.id));
  }

  // Linked vehicles + phones via RPC (respects RLS — no direct lead_phones read).
  const [{ data: vehicles }, { data: phonesRaw }] = await Promise.all([
    supabase
      .from("vehicles")
      .select("id, name, lot, image_url")
      .eq("current_lead_id", id)
      .is("deleted_at", null),
    supabase.rpc("get_lead_phones", { p_lead_id: id }),
  ]);
  const leadPhones = phonesRaw as LeadPhones | null;

  const stateName = (sid: string | null) =>
    allStates.find((st) => st.id === sid)?.name ?? "—";

  return (
    <div className="space-y-6">
      <BackLink href="/leads" label="Leads" />
      <PageHeader
        kicker={lead.type === "client" ? "Cliente" : "Prospecto"}
        title={lead.full_name}
        action={
          <Link href={`/leads/${id}/editar`} className="btn btn-ghost btn-sm">
            <Pencil size={14} /> Editar
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Info */}
          <Card className="p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Tipo">
                <LeadTypeBadge type={lead.type} />
              </Field>
              {lead.creator_seq != null && (
                <Field label="Número">
                  <p className="font-mono text-sm">
                    {isAdmin && lead.created_by !== profile.id
                      ? `${profileNamesById.get(lead.created_by) ?? "—"} #${lead.creator_seq}`
                      : `#${lead.creator_seq}`}
                  </p>
                </Field>
              )}
              <Field label="ID">
                <p className="font-mono text-sm text-(--color-ink-soft)">{lead.id.slice(0, 8)}</p>
              </Field>
              <div>
                <p className="label">Teléfono</p>
                {leadPhones?.full_access ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-sm">
                      <Phone size={13} className="text-(--color-copper)" />
                      <span className="tabular font-medium">
                        {leadPhones.primary}
                      </span>
                    </div>
                    {leadPhones.aux.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <Phone size={13} className="text-(--color-copper)" />
                        <span className="tabular font-medium">{p.phone}</span>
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
              <Field label="Edad">
                <p className="text-sm">{lead.age ?? "—"}</p>
              </Field>
              <Field label="Dirección">
                <p className="text-sm">{lead.address ?? "—"}</p>
              </Field>
              {(lead.city || lead.country) && (
                <Field label="Ubicación">
                  <p className="text-sm">
                    {[lead.city, lead.country].filter(Boolean).join(", ")}
                  </p>
                </Field>
              )}
              {lead.gender && (
                <Field label="Género">
                  <p className="text-sm capitalize">
                    {{ female: "Femenino", male: "Masculino", other: "Otro", unspecified: "Prefiere no decir" }[lead.gender] ?? lead.gender}
                  </p>
                </Field>
              )}
            </div>
            {lead.notes && (
              <div className="mt-4 border-t border-[var(--color-line)] pt-4">
                <p className="label">Notas</p>
                <p className="text-sm text-[var(--color-ink-soft)]">
                  {lead.notes}
                </p>
              </div>
            )}
            {!hasAccess && (
              <div className="mt-4 rounded border border-dashed border-[var(--color-line-strong)] bg-[var(--color-surface-2)] p-3 text-sm text-[var(--color-ink-soft)]">
                No tienes acceso a este lead.{" "}
                <span className="block pt-2">
                  <AcquireButton
                    onAcquire={acquireInactiveLead.bind(null, id)}
                  />
                </span>
              </div>
            )}
          </Card>

          {/* Follow-ups */}
          <Card className="p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-semibold">
                <MessageSquare
                  size={16}
                  className="text-[var(--color-copper)]"
                />{" "}
                Seguimiento
              </h2>
              {hasAccess && <AddFollowUp action={addFollowUp.bind(null, id)} />}
            </div>
            {followUps && followUps.length > 0 ? (
              <ul className="space-y-3">
                {followUps.map((f) => (
                  <li
                    key={f.id}
                    className="rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="badge">{followUpTypeLabel[f.type]}</span>
                      <span className="text-xs text-[var(--color-ink-faint)]">
                        {fmtDateTime(f.happened_at)}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-medium">{f.summary}</p>
                    {f.detail && (
                      <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
                        {f.detail}
                      </p>
                    )}
                    {f.is_reminder && f.reminder_at && (
                      <p className="mt-2 text-xs text-[var(--color-copper)]">
                        ⏰ Recordatorio: {fmtDateTime(f.reminder_at)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--color-ink-faint)]">
                Sin contactos registrados.
              </p>
            )}
          </Card>

          {/* Oportunidades */}
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <Target size={16} className="text-(--color-copper)" /> Oportunidades
            </h2>
            <OpportunitiesPanel
              leadId={id}
              opportunities={opportunities}
              states={allStates}
              transitions={transitions ?? []}
              role={profile.role}
              onCreateOpportunity={createOpportunity.bind(null, id)}
              onChangeState={changeOpportunityState.bind(null, id)}
            />
          </Card>

          {/* Linked vehicles */}
          <Card className="p-5">
            <h2 className="mb-4 flex items-center gap-2 font-semibold">
              <Car size={16} className="text-[var(--color-copper)]" /> Vehículos
              vinculados
            </h2>
            {vehicles && vehicles.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {vehicles.map((v) => (
                  <Link
                    key={v.id}
                    href={`/vehiculos/${v.id}`}
                    className="rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] p-3 transition-colors hover:border-[var(--color-copper)]"
                  >
                    <p className="text-xs text-[var(--color-ink-faint)]">
                      Lote {v.lot}
                    </p>
                    <p className="text-sm font-medium">{v.name}</p>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--color-ink-faint)]">
                Ningún vehículo vinculado.
              </p>
            )}
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-6">

          {canShare && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 font-semibold">
                <Share2 size={16} className="text-[var(--color-copper)]" />{" "}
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
                <KeyRound size={16} className="text-[var(--color-copper)]" />{" "}
                Portal del cliente
              </h2>
              <PortalPassword
                onRotate={rotatePortalPassword.bind(null, id)}
                leadPhone={leadPhones?.primary ?? lead.primary_phone ?? ""}
                leadName={lead.full_name}
              />
            </Card>
          )}

          <Card className="p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <History size={16} className="text-[var(--color-copper)]" />{" "}
              Historial de estados
            </h2>
            {history && history.length > 0 ? (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="flex gap-3 text-sm">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-copper)]" />
                    <div>
                      <p>
                        <span className="text-[var(--color-ink-faint)]">
                          {stateName(h.from_state_id)}
                        </span>{" "}
                        →{" "}
                        <span className="font-medium">
                          {stateName(h.to_state_id)}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--color-ink-faint)]">
                        {fmtDateTime(h.changed_at)}
                      </p>
                      {h.note && (
                        <p className="mt-0.5 text-xs text-[var(--color-ink-soft)]">
                          {h.note}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-[var(--color-ink-faint)]">
                Sin cambios de estado.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
