"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function changeOpportunityStage(
  opportunityId: string,
  toStageId: string,
  note: string | null,
) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_opportunity_stage", {
    p_opportunity_id: opportunityId,
    p_to_stage_id: toStageId,
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { error: error.message };
  revalidatePath("/oportunidades");
  return { ok: true };
}
