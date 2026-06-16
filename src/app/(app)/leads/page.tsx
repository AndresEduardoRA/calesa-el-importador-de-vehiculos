import Link from "next/link";
import { Plus, Users, Phone, PhoneOff } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import {
  PageHeader,
  Card,
  EmptyState,
  LeadTypeBadge,
  StatePill,
} from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { fmtDate, relativeTime, normalizeSearch } from "@/lib/utils";
import type { LeadSafe, StateRow, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    estado?: string;
    tipo?: string;
    orden?: string;
    frio?: string;
    page?: string;
  }>;
}) {
  const { q, estado, tipo, orden, frio, page: pageParam } = await searchParams;
  const sp = { q, estado, tipo, orden, frio, page: pageParam };
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const profile = await requireProfile();
  const isAdmin = profile.role === "admin" || profile.role === "owner";
  const supabase = await createClient();

  // const { data: states } = await supabase
  //   .from("lead_states")
  //   .select("*")
  //   .order("sort_order")
  //   .returns<StateRow[]>();

  let query = supabase.from("leads_safe").select("*", { count: "exact" });

  // ── Búsqueda ────────────────────────────────────────────────
  if (q) {
    const trimmedQ = normalizeSearch(q.trim()).replace(/[(),]/g, ""); // evita romper el parser del .or
    const conditions = [
      `full_name.ilike.%${trimmedQ}%`,
      `primary_phone.ilike.%${trimmedQ}%`,
    ];
    const numericQ = Number(trimmedQ);
    if (Number.isInteger(numericQ) && String(numericQ) === trimmedQ) {
      conditions.push(`creator_seq.eq.${numericQ}`);
    }
    query = query.or(conditions.join(","));
  }
  if (estado) query = query.eq("current_state_id", estado);
  if (tipo) query = query.eq("type", tipo);

  // ── Filtro: leads fríos (sin contacto en N días) ────────────
  if (frio) {
    const days = parseInt(frio, 10);
    if (!isNaN(days)) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      query = query.or(
        `last_follow_up_at.is.null,last_follow_up_at.lte.${cutoff.toISOString()}`,
      );
    }
  }

  // ── Ordenamiento ─────────────────────────────────────────────
  switch (orden) {
    case "reciente":
      query = query.order("created_at", { ascending: false });
      break;
    case "antiguo":
      query = query.order("created_at", { ascending: true });
      break;
    case "ultimo_contacto":
      query = query.order("last_follow_up_at", {
        ascending: false,
        nullsFirst: false,
      });
      break;
    case "sin_contacto":
      // Primero los que nunca se contactaron, luego los más fríos
      query = query.order("last_follow_up_at", {
        ascending: true,
        nullsFirst: true,
      });
      break;
    case "numero":
      query = query.order("creator_seq", { ascending: true });
      break;
    default:
      // Default: último contacto descendente (comportamiento original)
      query = query.order("last_follow_up_at", {
        ascending: false,
        nullsFirst: false,
      });
  }

  const { data: leads, count } = await query
    .range(from, to)
    .returns<LeadSafe[]>();
  // const stateById = new Map((states ?? []).map((st) => [st.id, st]));
  const total = count ?? 0;

  // Conteo de oportunidades abiertas por lead
  const leadIds = (leads ?? []).map((l) => l.id);
  let oppCountMap: Map<string, number> = new Map();
  if (leadIds.length > 0) {
    const { data: oppCounts } = await supabase
      .from("opportunities")
      .select("lead_id")
      .in("lead_id", leadIds)
      .eq("status", "open")
      .is("deleted_at", null);
    for (const row of oppCounts ?? []) {
      oppCountMap.set(row.lead_id, (oppCountMap.get(row.lead_id) ?? 0) + 1);
    }
  }

  let creatorNames: Map<string, string> = new Map();
  if (isAdmin) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, full_name")
      .returns<Pick<Profile, "id" | "full_name">[]>();
    creatorNames = new Map((profs ?? []).map((p) => [p.id, p.full_name]));
  }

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
        // states={(states ?? []).map((st) => ({
        //   id: st.id,
        //   name: st.name,
        //   color: st.color,
        // }))}
        extraFilters={[
          {
            param: "tipo",
            label: "Tipo",
            options: [
              { value: "prospect", label: "Prospecto" },
              { value: "client", label: "Cliente" },
            ],
          },
          {
            param: "orden",
            label: "Ordenar por",
            options: [
              { value: "ultimo_contacto", label: "Último seguimiento" },
              { value: "reciente", label: "Más reciente agregado" },
              { value: "antiguo", label: "Más antiguo agregado" },
              { value: "sin_contacto", label: "Sin seguimiento (más fríos)" },
              { value: "numero", label: "Número de lead" },
            ],
          },
          {
            param: "frio",
            label: "Sin seguimiento",
            options: [
              { value: "7", label: "+7 días sin seguimiento" },
              { value: "15", label: "+15 días sin seguimiento" },
              { value: "30", label: "+30 días sin seguimiento" },
            ],
          },
        ]}
      />

      {leads && leads.length > 0 ? (
        <>
          <div className="grid gap-3">
            {leads.map((lead) => {
              // const st = lead.current_state_id
              //   ? stateById.get(lead.current_state_id)
              //   : null;
              const openOpps = oppCountMap.get(lead.id) ?? 0;
              return (
                <Link key={lead.id} href={`/leads/${lead.id}`}>
                  <Card className="flex flex-wrap items-center justify-between gap-4 p-4 transition-colors hover:border-(--color-copper)">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-semibold">
                          {lead.full_name}
                        </p>
                        <LeadTypeBadge type={lead.type} />
                        {openOpps > 0 && (
                          <span className="badge badge-copper shrink-0">
                            {openOpps} oport.
                          </span>
                        )}
                        {lead.creator_seq != null && (
                          <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                            {isAdmin && lead.created_by !== profile.id
                              ? `${creatorNames.get(lead.created_by) ?? "?"} #${lead.creator_seq}`
                              : `#${lead.creator_seq}`}
                          </span>
                        )}
                        <span className="shrink-0 font-mono text-xs text-(--color-ink-faint)">
                          {lead.id.slice(0, 8)}
                        </span>
                      </div>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-(--color-ink-soft)">
                        {lead.phone_visible ? (
                          <>
                            <Phone size={13} /> {lead.primary_phone}
                          </>
                        ) : (
                          <>
                            <PhoneOff size={13} />{" "}
                            {lead.primary_phone ?? "Oculto"}
                          </>
                        )}
                        {(lead.city || lead.country) && (
                          <span className="text-(--color-ink-faint)">
                            · {[lead.city, lead.country].filter(Boolean).join(", ")}
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      {/* {st && <StatePill name={st.name} color={st.color} />} */}
                      <div className="text-right">
                        <p className="text-xs text-(--color-ink-faint)">
                          Último contacto
                        </p>
                        <p className="text-sm">
                          {lead.last_follow_up_at
                            ? relativeTime(lead.last_follow_up_at)
                            : "Nunca"}
                        </p>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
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
  );
}
