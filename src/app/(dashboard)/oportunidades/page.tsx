import { Settings2, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/features/auth/lib/auth";
import { PageHeader, EmptyState } from "@/components/ui/ui";
import type { OppForBoard } from "@/features/oportunidades/components/opportunities-board";
import { PipelineSelectorAndConfig } from "../../../features/oportunidades/components/pipeline-shell";
import {
  changeOpportunityStage,
  linkVehicleToOpportunity,
  unlinkVehicleFromOpportunity,
  addOpportunityFollowUp,
} from "@/features/oportunidades/actions/actions";
import {
  createPipeline,
  updatePipeline,
  deletePipeline,
  createStage,
  updateStage,
  deleteStage,
  setTransition,
  clearTransitions,
} from "@/features/oportunidades/actions/pipeline-actions";
import type {
  Opportunity,
  Pipeline,
  PipelineStage,
  PipelineTransition,
} from "@/types/database";

export const dynamic = "force-dynamic";

type OppRow = Opportunity & {
  lead: { id: string; full_name: string } | null;
  vehicle: { id: string; name: string } | null;
};

export default async function OportunidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ pipeline?: string; status?: string }>;
}) {
  const sp = await searchParams;
  await requireProfile();
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: pipelines } = await supabase
    .from("pipelines")
    .select("*")
    .eq("owner_id", user?.id)
    .order("is_default", { ascending: false })
    .order("name")
    .returns<Pipeline[]>();

  const allPipelines = pipelines ?? [];

  const selectedPipelineId =
    sp.pipeline ??
    allPipelines.find((p) => p.is_default)?.id ??
    allPipelines[0]?.id;

  if (!selectedPipelineId || allPipelines.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          kicker="Embudo"
          title="Oportunidades"
          subtitle="Crea tu primer embudo para empezar a gestionar oportunidades."
        />
        <EmptyState
          icon={<Target size={32} />}
          title="Sin embudos"
          description="Necesitas al menos un embudo para organizar tus oportunidades."
        />
        <PipelineSelectorAndConfig
          pipelines={[]}
          selectedPipelineId=""
          stages={[]}
          transitions={[]}
          onCreatePipeline={createPipeline}
          onUpdatePipeline={updatePipeline}
          onDeletePipeline={deletePipeline}
          onCreateStage={createStage.bind(null, "")}
          onUpdateStage={updateStage.bind(null, "")}
          onDeleteStage={deleteStage.bind(null, "")}
          onSetTransition={setTransition.bind(null, "")}
          onClearTransitions={clearTransitions.bind(null, "")}
          onChangeStage={changeOpportunityStage}
          onLinkVehicle={linkVehicleToOpportunity}
          onUnlinkVehicle={unlinkVehicleFromOpportunity}
          onAddFollowUp={addOpportunityFollowUp}
          opportunities={[]}
          lastFollowUpByLead={new Map()}
        />
      </div>
    );
  }

  const [{ data: stages }, { data: transitions }, { data: oppsRaw }] =
    await Promise.all([
      supabase
        .from("pipeline_stages")
        .select("*")
        .eq("pipeline_id", selectedPipelineId)
        .order("sort_order")
        .returns<PipelineStage[]>(),
      supabase
        .from("pipeline_transitions")
        .select("*")
        .eq("pipeline_id", selectedPipelineId)
        .returns<PipelineTransition[]>(),
      supabase
        .from("opportunities")
        .select("*, lead:leads_safe(id, full_name), vehicle:vehicles(id, name)")
        .eq("pipeline_id", selectedPipelineId)
        .eq("status", sp.status ?? "open")
        .is("deleted_at", null)
        .order("last_activity_at", { ascending: false, nullsFirst: false })
        .returns<OppRow[]>(),
    ]);

  const opportunities: OppForBoard[] = (oppsRaw ?? []).map((opp) => ({
    ...opp,
    leadName: opp.lead?.full_name ?? "Lead desconocido",
    leadId: opp.lead?.id ?? opp.lead_id,
    vehicleName: opp.vehicle?.name ?? null,
    vehicleId: opp.vehicle?.id ?? null,
  }));

  // Fetch the latest follow-up per lead for cards in this board
  const uniqueLeadIds = [...new Set(opportunities.map((o) => o.lead_id).filter(Boolean))];
  type LastFollowUp = {
    id: string;
    lead_id: string;
    type: string;
    summary: string;
    happened_at: string;
    is_reminder: boolean;
    reminder_at: string | null;
  };
  let lastFollowUpByLead: Map<string, LastFollowUp> = new Map();
  if (uniqueLeadIds.length > 0) {
    const { data: fuRows } = await supabase
      .from("follow_ups")
      .select("id, lead_id, type, summary, happened_at, is_reminder, reminder_at")
      .in("lead_id", uniqueLeadIds)
      .is("deleted_at", null)
      .order("happened_at", { ascending: false })
      .returns<LastFollowUp[]>();
    for (const f of fuRows ?? []) {
      if (!lastFollowUpByLead.has(f.lead_id)) lastFollowUpByLead.set(f.lead_id, f);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Embudo"
        title="Oportunidades"
        subtitle="Vista de embudo. Arrastra las tarjetas o usa los botones para cambiar etapa."
      />

      <PipelineSelectorAndConfig
        pipelines={allPipelines}
        selectedPipelineId={selectedPipelineId}
        stages={stages ?? []}
        transitions={transitions ?? []}
        onCreatePipeline={createPipeline}
        onUpdatePipeline={updatePipeline}
        onDeletePipeline={deletePipeline}
        onCreateStage={createStage.bind(null, selectedPipelineId)}
        onUpdateStage={updateStage.bind(null, selectedPipelineId)}
        onDeleteStage={deleteStage.bind(null, selectedPipelineId)}
        onSetTransition={setTransition.bind(null, selectedPipelineId)}
        onClearTransitions={clearTransitions.bind(null, selectedPipelineId)}
        onChangeStage={changeOpportunityStage}
        onLinkVehicle={linkVehicleToOpportunity}
        onUnlinkVehicle={unlinkVehicleFromOpportunity}
        onAddFollowUp={addOpportunityFollowUp}
        opportunities={opportunities}
        lastFollowUpByLead={lastFollowUpByLead}
      />
    </div>
  );
}
