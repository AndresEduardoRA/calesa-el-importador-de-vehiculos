import Link from "next/link";
// import nextDynamic from "next/dynamic";
import {
  Car,
  Users,
  Bell,
  Gavel,
  ArrowUpRight,
  CalendarClock,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { Card, PageHeader, StatePill, EmptyState } from "@/components/ui";
import { fmtDateTime, relativeTime, followUpTypeLabel } from "@/lib/utils";
import { DollarInputs } from "@/components/dollar-inputs";
import { ConfiguracionModal } from "@/components/configuracion-modal";
import { ConfiguracionPanel } from "@/components/configuracion-panel";
import {
  LeadsListClient,
  type LeadFollowUpPreview,
  type LeadQuotePreview,
} from "@/app/(app)/leads/leads-list";
import type {
  Vehicle,
  FollowUp,
  LeadSafe,
  LeadTag,
  AppSettings,
  Port,
} from "@/types/database";
import PortsMap from "@/components/ports-map";

// const PortsMap = nextDynamic(() => import("@/components/ports-map"), { ssr: false });

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await requireProfile();
  const supabase = await createClient();
  const role = profile.role;

  // ── Contadores comunes a todos los roles ─────────────────────────────────
  const [vehiclesCount, leadsCount, auctionsCount, unreadCount] =
    await Promise.all([
      supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null),
      supabase.from("leads_safe").select("*", { count: "exact", head: true }),
      supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .not("auction_end_at", "is", null)
        .gt("auction_end_at", new Date().toISOString()),
      supabase
        .from("notifications")
        .select("*", { count: "exact", head: true })
        .eq("recipient_id", profile.id)
        .eq("is_read", false),
    ]);

  // ── Datos específicos por rol ─────────────────────────────────────────────

  // ADVISOR: leads recientes en lugar de vehículos
  let advisorLeads: LeadSafe[] = [];
  let advisorOppCountMap: Map<string, number> = new Map();
  let advisorFollowUpsByLead: Map<string, LeadFollowUpPreview[]> = new Map();
  let advisorQuotesByLead: Map<string, LeadQuotePreview[]> = new Map();
  let advisorTagsByLead: Map<string, LeadTag[]> = new Map();
  let advisorReminders: FollowUp[] = [];

  if (role === "advisor") {
    const [leadsRes, remindersRes] = await Promise.all([
      supabase
        .from("leads_safe")
        .select("*")
        .order("last_follow_up_at", { ascending: false, nullsFirst: false })
        .limit(20)
        .returns<LeadSafe[]>(),
      supabase
        .from("follow_ups")
        .select("*")
        .eq("advisor_id", profile.id)
        .eq("is_reminder", true)
        .eq("status", "pending")
        .is("deleted_at", null)
        .order("reminder_at", { ascending: true })
        .limit(5),
    ]);

    advisorLeads = leadsRes.data ?? [];
    advisorReminders = (remindersRes.data ?? []) as FollowUp[];

    const leadIds = advisorLeads.map((l) => l.id);
    if (leadIds.length > 0) {
      const [oppRes, fuRes, quotesRes, tagsRes, tagAssignRes] =
        await Promise.all([
          supabase
            .from("opportunities")
            .select("lead_id")
            .in("lead_id", leadIds)
            .eq("status", "open")
            .is("deleted_at", null),
          supabase
            .from("follow_ups")
            .select("id, lead_id, type, summary, happened_at")
            .in("lead_id", leadIds)
            .is("deleted_at", null)
            .order("happened_at", { ascending: false })
            .returns<LeadFollowUpPreview[]>(),
          supabase
            .from("quotes")
            .select(
              "id, lead_id, created_at, computed_total_usd, computed_total_bob, kind, status, title, vehicle:vehicles(id, name, lot)",
            )
            .in("lead_id", leadIds)
            .order("created_at", { ascending: false })
            .returns<LeadQuotePreview[]>(),
          supabase
            .from("lead_tags")
            .select("*")
            .order("name")
            .returns<LeadTag[]>(),
          supabase
            .from("lead_tag_assignments")
            .select("lead_id, tag_id")
            .in("lead_id", leadIds),
        ]);

      for (const row of oppRes.data ?? []) {
        advisorOppCountMap.set(
          row.lead_id,
          (advisorOppCountMap.get(row.lead_id) ?? 0) + 1,
        );
      }
      for (const fu of fuRes.data ?? []) {
        const arr = advisorFollowUpsByLead.get(fu.lead_id) ?? [];
        if (arr.length < 3) {
          arr.push(fu);
          advisorFollowUpsByLead.set(fu.lead_id, arr);
        }
      }
      for (const q of quotesRes.data ?? []) {
        const arr = advisorQuotesByLead.get(q.lead_id) ?? [];
        if (arr.length < 3) {
          arr.push(q);
          advisorQuotesByLead.set(q.lead_id, arr);
        }
      }
      const tagMap = new Map<string, LeadTag>(
        (tagsRes.data ?? []).map((t) => [t.id, t]),
      );
      for (const row of tagAssignRes.data ?? []) {
        const tag = tagMap.get(row.tag_id);
        if (!tag) continue;
        const arr = advisorTagsByLead.get(row.lead_id) ?? [];
        arr.push(tag);
        advisorTagsByLead.set(row.lead_id, arr);
      }
    }
  }

  // ADMIN & OWNER: vehículos recientes, estados de vehículo
  let recentVehicles: Partial<Vehicle>[] = [];
  let states: { id: string; name: string; color: string }[] = [];

  if (role === "admin" || role === "owner") {
    const [vRes, sRes] = await Promise.all([
      supabase
        .from("vehicles")
        .select(
          "id, name, lot, year, price, image_url, current_state_id, created_at",
        )
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(5),
      supabase.from("vehicle_states").select("*").order("sort_order"),
    ]);
    recentVehicles = (vRes.data ?? []) as Partial<Vehicle>[];
    states = vRes.error ? [] : (sRes.data ?? []);
  }

  // ADMIN & OWNER: recordatorios
  let myReminders: FollowUp[] = [];
  if (role !== "owner") {
    const { data } = await supabase
      .from("follow_ups")
      .select("*")
      .eq("advisor_id", profile.id)
      .eq("is_reminder", true)
      .eq("status", "pending")
      .is("deleted_at", null)
      .order("reminder_at", { ascending: true })
      .limit(5);
    myReminders = (data ?? []) as FollowUp[];
  }

  // ADMIN: settings para inputs de dólar y PortsMap
  let settings: AppSettings | null = null;
  let adminPorts: Port[] = [];

  if (role === "admin") {
    const [sRes, pRes] = await Promise.all([
      supabase
        .from("app_settings")
        .select("quote_official_dollar, quote_blue_dollar, quote_exchange_mode")
        .eq("id", 1)
        .maybeSingle<AppSettings>(),
      supabase.from("ports").select("*").order("name").returns<Port[]>(),
    ]);
    settings = sRes.data;
    adminPorts = pRes.data ?? [];
  }

  const stateMap = new Map(states.map((s) => [s.id, s]));

  return (
    <>
      <PageHeader
        kicker={`Hola, ${profile.full_name.split(" ")[0]}`}
        title="Resumen"
        subtitle="Vista general de tu operación de importación."
      />

      {/* Stats grid — igual para todos */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatLink
          href="/vehiculos"
          icon={<Car size={16} />}
          label="Vehículos"
          value={vehiclesCount.count ?? 0}
        />
        <StatLink
          href="/leads"
          icon={<Users size={16} />}
          label="Leads accesibles"
          value={leadsCount.count ?? 0}
        />
        <StatLink
          href="/vehiculos?subasta=activa"
          icon={<Gavel size={16} />}
          label="Subastas activas"
          value={auctionsCount.count ?? 0}
          accent
        />
        <StatLink
          href="/notificaciones"
          icon={<Bell size={16} />}
          label="Sin leer"
          value={unreadCount.count ?? 0}
        />
      </div>

      {/* ── ADVISOR ───────────────────────────────────────────────────────── */}
      {role === "advisor" && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Leads recientes (col-span-2) */}
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Leads recientes</h2>
              <Link
                href="/leads"
                className="flex items-center gap-1 text-sm text-(--color-copper) hover:underline"
              >
                Ver todos <ArrowUpRight size={14} />
              </Link>
            </div>
            {advisorLeads.length === 0 ? (
              <EmptyState
                title="Sin leads"
                description="Aún no tienes leads asignados."
              />
            ) : (
              <LeadsListClient
                leads={advisorLeads}
                oppCountMap={advisorOppCountMap}
                followUpsByLead={advisorFollowUpsByLead}
                quotesByLead={advisorQuotesByLead}
                creatorNames={new Map()}
                isAdmin={false}
                currentProfileId={profile.id}
                tagsByLead={advisorTagsByLead}
              />
            )}
          </div>

          {/* Mis recordatorios */}
          <div>
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-(--color-line) px-5 py-3.5">
                <CalendarClock size={16} className="text-(--color-copper)" />
                <h2 className="font-semibold">Mis recordatorios</h2>
              </div>
              <RemindersBody reminders={advisorReminders} />
            </Card>
          </div>
        </div>
      )}

      {/* ── ADMIN ─────────────────────────────────────────────────────────── */}
      {role === "admin" && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* PortsMap (col-span-2) */}
          <div className="lg:col-span-2">
            <Card className="overflow-hidden p-4">
              <PortsMap userId={profile.id} initialPorts={adminPorts} />
            </Card>
          </div>

          {/* Panel derecho */}
          <div className="space-y-6">
            {/* Mis recordatorios */}
            <Card className="overflow-hidden">
              <div className="flex items-center gap-2 border-b border-(--color-line) px-5 py-3.5">
                <CalendarClock size={16} className="text-(--color-copper)" />
                <h2 className="font-semibold">Mis recordatorios</h2>
              </div>
              <RemindersBody reminders={myReminders} />
            </Card>

            {/* Inputs de dólar */}
            <Card className="p-5">
              {settings ? (
                <DollarInputs
                  initialOfficial={settings.quote_official_dollar}
                  initialBlue={settings.quote_blue_dollar}
                  exchangeMode={(settings.quote_exchange_mode as "official" | "blue" | "both") ?? "both"}
                />
              ) : (
                <p className="text-sm text-(--color-ink-faint)">
                  Sin configuración de dólar.
                </p>
              )}
            </Card>

            {/* Inventario por estado */}
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Inventario por estado</h2>
              <StateDistribution states={states} />
            </Card>

            {/* Ver configuración completa */}
            <Card className="p-3">
              <ConfiguracionModal
                panel={<ConfiguracionPanel profile={profile} />}
              />
            </Card>
          </div>
        </div>
      )}

      {/* ── OWNER ─────────────────────────────────────────────────────────── */}
      {role === "owner" && (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Vehículos recientes (col-span-2) */}
          <div className="lg:col-span-2 space-y-6">
            <RecentVehiclesCard vehicles={recentVehicles} stateMap={stateMap} />
          </div>

          {/* Sin recordatorios; solo inventario por estado */}
          <div className="space-y-6">
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Inventario por estado</h2>
              <StateDistribution states={states} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

// ── Sub-componentes ───────────────────────────────────────────────────────────

function StatLink({
  href,
  icon,
  label,
  value,
  accent,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  value: number;
  accent?: boolean;
}) {
  return (
    <Link href={href} className="group">
      <Card className="p-4 transition-colors group-hover:border-(--color-line-strong)">
        <div className="flex items-center gap-2 text-(--color-ink-faint)">
          {icon}
          <span className="text-[0.68rem] font-bold uppercase tracking-widest">
            {label}
          </span>
        </div>
        <p
          className={`tabular mt-3 text-3xl font-semibold leading-none ${accent ? "text-(--color-copper)" : ""}`}
        >
          {value}
        </p>
      </Card>
    </Link>
  );
}

function RemindersBody({ reminders }: { reminders: FollowUp[] }) {
  if (reminders.length === 0) {
    return (
      <p className="px-5 py-8 text-center text-sm text-(--color-ink-faint)">
        Sin recordatorios pendientes
      </p>
    );
  }
  return (
    <ul className="divide-y divide-(--color-line)">
      {reminders.map((r) => (
        <li key={r.id} className="px-5 py-3">
          <Link href={`/leads/${r.lead_id}`} className="block hover:opacity-80">
            <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-(--color-copper)">
              {followUpTypeLabel[r.type]}
            </p>
            <p className="text-sm font-medium leading-snug">{r.summary}</p>
            <p className="mt-1 text-xs text-(--color-ink-faint)">
              {fmtDateTime(r.reminder_at)}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RecentVehiclesCard({
  vehicles,
  stateMap,
}: {
  vehicles: Partial<Vehicle>[];
  stateMap: Map<string, { id: string; name: string; color: string }>;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-(--color-line) px-5 py-3.5">
        <h2 className="font-semibold">Vehículos recientes</h2>
        <Link
          href="/vehiculos"
          className="flex items-center gap-1 text-sm text-(--color-copper) hover:underline"
        >
          Ver todos <ArrowUpRight size={14} />
        </Link>
      </div>
      {vehicles.length === 0 ? (
        <div className="p-5">
          <EmptyState
            title="Sin vehículos aún"
            description="Cuando registres vehículos aparecerán aquí."
          />
        </div>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {vehicles.map((v) => {
            const st = v.current_state_id
              ? stateMap.get(v.current_state_id)
              : null;
            return (
              <li key={v.id}>
                <Link
                  href={`/vehiculos/${v.id}`}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-(--color-surface-2)"
                >
                  <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-(--color-surface-2)">
                    {v.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.image_url}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Car size={18} className="text-(--color-ink-faint)" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{v.name}</p>
                    <p className="text-xs text-(--color-ink-faint)">
                      Lote {v.lot} · {v.year ?? "—"}
                    </p>
                  </div>
                  <StatePill name={st?.name ?? null} color={st?.color} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

async function StateDistribution({
  states,
}: {
  states: { id: string; name: string; color: string }[];
}) {
  const supabase = await createClient();
  const counts = await Promise.all(
    states.map(async (s) => {
      const { count } = await supabase
        .from("vehicles")
        .select("*", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("current_state_id", s.id);
      return { state: s, count: count ?? 0 };
    }),
  );
  const total = counts.reduce((a, b) => a + b.count, 0) || 1;
  const active = counts.filter((c) => c.count > 0);

  if (active.length === 0)
    return (
      <p className="text-sm text-(--color-ink-faint)">Sin datos todavía.</p>
    );

  return (
    <div className="space-y-2.5">
      {active.map(({ state, count }) => (
        <div key={state.id}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: state.color }}
              />
              {state.name}
            </span>
            <span className="tabular text-(--color-ink-soft)">{count}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-(--color-surface-2)">
            <div
              className="h-full rounded-full"
              style={{
                width: `${(count / total) * 100}%`,
                background: state.color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
