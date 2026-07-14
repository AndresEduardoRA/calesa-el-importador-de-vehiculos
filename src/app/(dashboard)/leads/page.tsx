import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import {
  PageHeader,
  EmptyState,
} from "@/components/ui/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { PaginationBar } from "@/components/ui/pagination";
import type { LeadSafe, Profile, LeadTag } from "@/types/database";
import { LEAD_ORIGIN_OPTIONS } from "@/features/leads/lib/lead-origin";
import {
  LeadsListClient,
  type LeadFollowUpPreview,
  type LeadQuotePreview,
} from "../../../features/leads/components/leads-list";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    estado?: string;
    tipo?: string;
    origen?: string;
    orden?: string;
    frio?: string;
    etiqueta?: string;
    page?: string;
  }>;
}) {
  const { q, estado, tipo, origen, orden, frio, etiqueta, page: pageParam } = await searchParams;
  const sp = { q, estado, tipo, origen, orden, frio, etiqueta, page: pageParam };
  const page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;

  const profile = await requireProfile();
  const { role } = await getPerspective();
  const isAdmin = role === "admin" || role === "owner";
  const supabase = await createClient();

  // const { data: states } = await supabase
  //   .from("lead_states")
  //   .select("*")
  //   .order("sort_order")
  //   .returns<StateRow[]>();

  let leads: LeadSafe[] | null = null;
  let total = 0;

  if (q) {
    // Usa RPC search_leads para búsqueda sin acento y con acceso respetado
    const { data } = await supabase
      .rpc("search_leads", { p_q: q.trim(), p_limit: PAGE_SIZE });
    leads = (data as LeadSafe[] | null) ?? [];
    total = leads.length;
  } else {
    // ── Filtro: leads con una etiqueta propia ───────────────────
    let tagLeadIds: string[] | null = null;
    if (etiqueta) {
      const { data: assignRows, error: assignErr } = await supabase
        .from("lead_tag_assignments")
        .select("lead_id")
        .eq("tag_id", etiqueta);
      if (assignErr) {
        console.error(
          "[leads] filtro por etiqueta: fallo leyendo lead_tag_assignments",
          assignErr,
        );
      }
      tagLeadIds = (assignRows ?? []).map((r) => r.lead_id);
      if (tagLeadIds.length === 0) {
        // Sin coincidencias (o sin acceso): centinela que no matchea ningún lead.
        tagLeadIds = ["00000000-0000-0000-0000-000000000000"];
      }
    }

    let query = supabase.from("leads_safe").select("*", { count: "exact" });

    if (estado) query = query.eq("current_state_id", estado);
    if (tipo) query = query.eq("type", tipo);
    if (origen) query = query.eq("origin", origen);
    if (tagLeadIds) query = query.in("id", tagLeadIds);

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
        query = query.order("last_follow_up_at", {
          ascending: true,
          nullsFirst: true,
        });
        break;
      case "numero":
        query = query.order("creator_seq", { ascending: true });
        break;
      default:
        query = query.order("last_follow_up_at", {
          ascending: false,
          nullsFirst: false,
        });
    }

    const { data, count } = await query
      .range(from, to)
      .returns<LeadSafe[]>();
    leads = data ?? [];
    total = count ?? 0;
  }

  // Batch fetches for drawer previews
  const leadIds = (leads ?? []).map((l) => l.id);
  let oppCountMap: Map<string, number> = new Map();
  let followUpsByLead: Map<string, LeadFollowUpPreview[]> = new Map();
  let quotesByLead: Map<string, LeadQuotePreview[]> = new Map();

  if (leadIds.length > 0) {
    const [oppResult, fuResult, quotesResult] = await Promise.all([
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
    ]);

    for (const row of oppResult.data ?? []) {
      oppCountMap.set(row.lead_id, (oppCountMap.get(row.lead_id) ?? 0) + 1);
    }
    for (const fu of fuResult.data ?? []) {
      const arr = followUpsByLead.get(fu.lead_id) ?? [];
      if (arr.length < 3) {
        arr.push(fu);
        followUpsByLead.set(fu.lead_id, arr);
      }
    }
    for (const q of quotesResult.data ?? []) {
      const arr = quotesByLead.get(q.lead_id) ?? [];
      if (arr.length < 3) {
        arr.push(q);
        quotesByLead.set(q.lead_id, arr);
      }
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

  // Etiquetas personales + asignaciones para los leads de esta página
  const [{ data: myTagsRaw }, { data: tagAssignmentsRaw }] = await Promise.all([
    supabase.from("lead_tags").select("*").order("name").returns<LeadTag[]>(),
    leadIds.length > 0
      ? supabase
          .from("lead_tag_assignments")
          .select("lead_id, tag_id")
          .in("lead_id", leadIds)
      : Promise.resolve({ data: [] }),
  ]);
  const myTags = myTagsRaw ?? [];
  const tagMap = new Map<string, LeadTag>(myTags.map((t) => [t.id, t]));
  const tagsByLead = new Map<string, LeadTag[]>();
  for (const row of tagAssignmentsRaw ?? []) {
    const tag = tagMap.get(row.tag_id);
    if (!tag) continue;
    const arr = tagsByLead.get(row.lead_id) ?? [];
    arr.push(tag);
    tagsByLead.set(row.lead_id, arr);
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
              { value: "lead", label: "Lead" },
              { value: "prospect", label: "Prospecto" },
              { value: "client", label: "Cliente" },
            ],
          },
          {
            param: "origen",
            label: "Origen",
            options: LEAD_ORIGIN_OPTIONS.map((o) => ({
              value: o.value,
              label: o.label,
            })),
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
          ...(myTags.length > 0
            ? [
                {
                  param: "etiqueta",
                  label: "Etiqueta",
                  options: myTags.map((t) => ({ value: t.id, label: t.name })),
                },
              ]
            : []),
        ]}
      />

      {leads && leads.length > 0 ? (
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
