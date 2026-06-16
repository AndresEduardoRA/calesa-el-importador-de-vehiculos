import { Settings2, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, EmptyState } from "@/components/ui";
import { OpportunitiesBoard } from "@/components/opportunities-board";
import type { OppForBoard } from "@/components/opportunities-board";
import { PipelineSelectorAndConfig } from "./pipeline-shell";
import { changeOpportunityStage } from "./actions";
import {
  createPipeline,
  updatePipeline,
  deletePipeline,
  createStage,
  updateStage,
  deleteStage,
  setTransition,
  clearTransitions,
} from "./pipeline-actions";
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
          opportunities={[]}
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
        opportunities={opportunities}
      />
    </div>
  );
}
