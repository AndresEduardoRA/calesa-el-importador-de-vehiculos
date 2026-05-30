import Link from "next/link";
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
import { Card, PageHeader, Stat, StatePill, EmptyState } from "@/components/ui";
import { fmtDate, fmtDateTime, relativeTime, followUpTypeLabel } from "@/lib/utils";
import type { Vehicle, StateRow, FollowUp } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const profile = await requireProfile();
  const supabase = await createClient();

  const [
    vehiclesCount,
    leadsCount,
    auctionsCount,
    unreadCount,
    recentVehicles,
    states,
    myReminders,
  ] = await Promise.all([
    supabase
      .from("vehicles")
      .select("*", { count: "exact", head: true })
      .is("deleted_at", null),
    supabase
      .from("leads_safe")
      .select("*", { count: "exact", head: true }),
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
    supabase
      .from("vehicles")
      .select("id, name, lot, year, price, image_url, current_state_id, created_at")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("vehicle_states").select("*").order("sort_order"),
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

  const stateMap = new Map(
    (states.data as StateRow[] | null)?.map((s) => [s.id, s]) ?? [],
  );

  return (
    <>
      <PageHeader
        kicker={`Hola, ${profile.full_name.split(" ")[0]}`}
        title="Resumen"
        subtitle="Vista general de tu operación de importación."
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatLink href="/vehiculos" icon={<Car size={16} />} label="Vehículos" value={vehiclesCount.count ?? 0} />
        <StatLink href="/leads" icon={<Users size={16} />} label="Leads accesibles" value={leadsCount.count ?? 0} />
        <StatLink href="/vehiculos?subasta=activa" icon={<Gavel size={16} />} label="Subastas activas" value={auctionsCount.count ?? 0} accent />
        <StatLink href="/notificaciones" icon={<Bell size={16} />} label="Sin leer" value={unreadCount.count ?? 0} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] px-5 py-3.5">
              <h2 className="font-semibold">Vehículos recientes</h2>
              <Link href="/vehiculos" className="flex items-center gap-1 text-sm text-[var(--color-copper)] hover:underline">
                Ver todos <ArrowUpRight size={14} />
              </Link>
            </div>
            {!recentVehicles.data || recentVehicles.data.length === 0 ? (
              <div className="p-5">
                <EmptyState title="Sin vehículos aún" description="Cuando registres vehículos aparecerán aquí." />
              </div>
            ) : (
              <ul className="divide-y divide-[var(--color-line)]">
                {(recentVehicles.data as Partial<Vehicle>[]).map((v) => {
                  const st = v.current_state_id ? stateMap.get(v.current_state_id) : null;
                  return (
                    <li key={v.id}>
                      <Link href={`/vehiculos/${v.id}`} className="flex items-center gap-4 px-5 py-3 hover:bg-[var(--color-surface-2)]">
                        <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-[var(--color-surface-2)]">
                          {v.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={v.image_url} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Car size={18} className="text-[var(--color-ink-faint)]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{v.name}</p>
                          <p className="text-xs text-[var(--color-ink-faint)]">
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
        </div>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[var(--color-line)] px-5 py-3.5">
              <CalendarClock size={16} className="text-[var(--color-copper)]" />
              <h2 className="font-semibold">Mis recordatorios</h2>
            </div>
            {!myReminders.data || myReminders.data.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[var(--color-ink-faint)]">
                Sin recordatorios pendientes
              </p>
            ) : (
              <ul className="divide-y divide-[var(--color-line)]">
                {(myReminders.data as FollowUp[]).map((r) => (
                  <li key={r.id} className="px-5 py-3">
                    <Link href={`/leads/${r.lead_id}`} className="block hover:opacity-80">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-wide text-[var(--color-copper)]">
                        {followUpTypeLabel[r.type]}
                      </p>
                      <p className="text-sm font-medium leading-snug">{r.summary}</p>
                      <p className="mt-1 text-xs text-[var(--color-ink-faint)]">
                        {fmtDateTime(r.reminder_at)}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-5">
            <h2 className="mb-3 font-semibold">Inventario por estado</h2>
            <StateDistribution states={(states.data as StateRow[]) ?? []} supabasePromise={supabase} />
          </Card>
        </div>
      </div>
    </>
  );
}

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
      <Card className="p-4 transition-colors group-hover:border-[var(--color-line-strong)]">
        <div className="flex items-center gap-2 text-[var(--color-ink-faint)]">
          {icon}
          <span className="text-[0.68rem] font-bold uppercase tracking-widest">{label}</span>
        </div>
        <p className={`tabular mt-3 text-3xl font-semibold leading-none ${accent ? "text-[var(--color-copper)]" : ""}`}>
          {value}
        </p>
      </Card>
    </Link>
  );
}

async function StateDistribution({
  states,
}: {
  states: StateRow[];
  supabasePromise: unknown;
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
    return <p className="text-sm text-[var(--color-ink-faint)]">Sin datos todavía.</p>;

  return (
    <div className="space-y-2.5">
      {active.map(({ state, count }) => (
        <div key={state.id}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: state.color }} />
              {state.name}
            </span>
            <span className="tabular text-[var(--color-ink-soft)]">{count}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
            <div className="h-full rounded-full" style={{ width: `${(count / total) * 100}%`, background: state.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}
