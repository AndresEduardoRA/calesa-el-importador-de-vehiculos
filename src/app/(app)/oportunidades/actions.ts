"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function changeOpportunityStateDirect(
  opportunityId: string,
  toStateId: string,
  note: string | null,
) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_opportunity_state", {
    p_opportunity_id: opportunityId,
    p_to_state_id: toStateId,
    ...(note ? { p_note: note } : {}),
  });
  if (error) return { error: error.message };
  revalidatePath("/oportunidades");
  return { ok: true };
}
