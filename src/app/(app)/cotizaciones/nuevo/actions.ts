"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { computeQuote, quoteInsertRow, type QuoteInputs } from "@/lib/quote";

export async function saveQuote(
  inputs: QuoteInputs,
  links: { vehicle_id?: string | null; lead_id?: string | null; vehicle_type?: string | null },
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const computed = computeQuote(inputs);
  const row = quoteInsertRow(inputs, computed, user.id, links);

  const { error } = await supabase.from("quotes").insert(row);

  if (error) return { error: error.message };

  if (links.vehicle_id) {
    const { error: vehicleError } = await supabase.rpc("update_vehicle_price", {
      p_vehicle_id: links.vehicle_id,
      p_price: computed.computed_total_usd,
    });

    if (vehicleError) return { error: vehicleError.message };
  }

  revalidatePath("/cotizaciones");
  redirect("/cotizaciones");
}
