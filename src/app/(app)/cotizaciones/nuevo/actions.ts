"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { computeQuote, quoteInsertRow, type QuoteInputs } from "@/lib/quote";
import type { CopartScrapedData } from "@/app/(app)/vehiculos/actions-copart";
import type { LeadSafe, Vehicle } from "@/types/database";

export async function saveQuote(
  inputs: QuoteInputs,
  links: {
    vehicle_id?: string | null;
    lead_id?: string | null;
    vehicle_type?: string | null;
    reference_url?: string | null;
    kind?: string | null;
  },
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

const LEAD_PAGE = 30;

export async function searchLeads(
  query: string,
  offset = 0,
): Promise<{ leads: Pick<LeadSafe, "id" | "full_name">[]; hasMore: boolean }> {
  const supabase = await createClient();
  let q = supabase
    .from("leads_safe")
    .select("id, full_name")
    .order("full_name")
    .range(offset, offset + LEAD_PAGE - 1);
  if (query.trim()) {
    q = q.ilike("full_name", `%${query.trim()}%`);
  }
  const { data, error } = await q;
  if (error) return { leads: [], hasMore: false };
  const leads = data ?? [];
  return { leads, hasMore: leads.length === LEAD_PAGE };
}

export async function lookupVehicleByLot(lot: string): Promise<{
  vehicle: Pick<Vehicle, "id" | "lot" | "name" | "image_url"> | null;
  error?: string;
}> {
  const clean = lot.trim();
  if (!clean) return { vehicle: null };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("vehicles")
    .select("id, lot, name, image_url")
    .eq("lot", clean)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { vehicle: null, error: error.message };
  return { vehicle: data };
}

export async function createVehicleFromScrapedData(
  lot: string,
  scraped: CopartScrapedData,
): Promise<{ id?: string; error?: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { data, error } = await supabase
    .from("vehicles")
    .insert({
      lot: lot.trim(),
      name: scraped.name ?? "",
      year: scraped.year ?? null,
      color: scraped.color ?? null,
      transmission: scraped.transmission ?? null,
      mileage: scraped.mileage ?? null,
      location: scraped.location ?? null,
      image_url: scraped.images?.[0] ?? null,
      image_url_2: scraped.images?.[1] ?? null,
      image_url_3: scraped.images?.[2] ?? null,
      image_url_4: scraped.images?.[3] ?? null,
      image_url_5: scraped.images?.[4] ?? null,
      auction_date: scraped.auction_date ?? null,
      auction_end_at: scraped.auction_end_at ?? null,
      created_by: user.id,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  return { id: data.id };
}
