import { Target } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { OpportunitiesBoard } from "@/components/opportunities-board";
import { changeOpportunityStateDirect } from "./actions";
import type { Opportunity, StateRow, StateTransition } from "@/types/database";

export const dynamic = "force-dynamic";

type OppRow = Opportunity & {
  lead: { id: string; full_name: string } | null;
  vehicle: {
    id: string;
    name: string;
    current_state_id: string | null;
  } | null;
};

export default async function OportunidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const profile = await requireProfile();
  const supabase = await createClient();

  const [{ data: states }, { data: transitions }, { data: oppsRaw }] =
    await Promise.all([
      supabase
        .from("lead_states")
        .select("*")
        .order("sort_order")
        .returns<StateRow[]>(),
      supabase
        .from("lead_state_transitions")
        .select("*")
        .returns<StateTransition[]>(),
      supabase
        .from("opportunities")
        .select(
          "*, lead:leads_safe(id, full_name), vehicle:vehicles(id, name, current_state_id)",
        )
        .is("deleted_at", null)
        .eq("status", sp.status ?? "open")
        .order("last_activity_at", { ascending: false, nullsFirst: false })
        .returns<OppRow[]>(),
    ]);

  const allStates = states ?? [];
  const vehicleStateMap = new Map<string, { name: string; color: string }>();

  // Collect vehicle_state_ids to resolve names
  const vehicleStateIds = [
    ...new Set(
      (oppsRaw ?? [])
        .map((o) => o.vehicle?.current_state_id)
        .filter((id): id is string => !!id),
    ),
  ];
  if (vehicleStateIds.length > 0) {
    const { data: vStates } = await supabase
      .from("vehicle_states")
      .select("id, name, color")
      .in("id", vehicleStateIds);
    for (const vs of vStates ?? []) {
      vehicleStateMap.set(vs.id, { name: vs.name, color: vs.color });
    }
  }

  const opportunities = (oppsRaw ?? []).map((opp) => {
    const vStateId = opp.vehicle?.current_state_id;
    const vState = vStateId ? vehicleStateMap.get(vStateId) : null;
    return {
      ...opp,
      leadName: opp.lead?.full_name ?? "Lead desconocido",
      leadId: opp.lead?.id ?? opp.lead_id,
      vehicleName: opp.vehicle?.name ?? null,
      vehicleId: opp.vehicle?.id ?? null,
      vehicleStateName: vState?.name ?? null,
      vehicleStateColor: vState?.color ?? null,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Embudo"
        title="Oportunidades"
        subtitle="Vista de embudo. Arrastra las tarjetas o usa los botones para cambiar etapa."
      />

      <FilterBar
        placeholder="Filtrar por estado…"
        extraFilters={[
          {
            param: "status",
            label: "Estado",
            options: [
              { value: "open", label: "Abiertas" },
              { value: "won", label: "Ganadas" },
              { value: "lost", label: "Perdidas" },
              { value: "cancelled", label: "Canceladas" },
            ],
          },
        ]}
      />

      {opportunities.length === 0 ? (
        <EmptyState
          icon={<Target size={32} />}
          title="Sin oportunidades"
          description="No hay oportunidades que coincidan con el filtro seleccionado."
        />
      ) : (
        <OpportunitiesBoard
          opportunities={opportunities}
          states={allStates}
          transitions={transitions ?? []}
          role={profile.role}
          onChangeState={changeOpportunityStateDirect}
        />
      )}
    </div>
  );
}
