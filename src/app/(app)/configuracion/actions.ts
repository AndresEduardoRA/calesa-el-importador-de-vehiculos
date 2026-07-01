"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function num(v: FormDataEntryValue | null): number {
  const n = Number((v as string | null)?.trim());
  return Number.isFinite(n) ? n : 0;
}
function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim();
  return t ? t : null;
}

const NUMERIC_KEYS = [
  "quote_commission",
  "quote_documentation",
  "quote_hybrid_export_cost",
  "quote_official_dollar",
  "quote_blue_dollar",
  "quote_unified_dollar",
  "quote_fees_percent",
  "quote_transfer_percent",
  "quote_gasoline_dp_factor",
  "quote_sure_percent",
  "quote_flete",
  "quote_gto_pto",
  "quote_gto_garage",
  "quote_utility",
  "quote_ga_percent",
  "quote_iva_percent",
  "quote_ice_percent",
  "quote_policy_garage_invoice",
  "quote_policy_agencia",
  "quote_policy_gas_and_sao",
  "quote_policy_sales_invoice",
  "quote_policy_storage",
  "quote_china_export_docs",
  "quote_china_crane",
  "quote_china_logistics_commission",
  "quote_china_entry_docs",
  "quote_china_ga_percent",
  "quote_china_iva_percent",
  "quote_china_ice_percent",
  "quote_participation_guarantee_percent",
] as const;

export async function updateSettings(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const payload: Record<string, number | boolean | string> = {
    registration_open: formData.get("registration_open") === "on",
    quote_exchange_mode: (formData.get("quote_exchange_mode") as string) || "both",
    quote_show_bob: formData.get("quote_show_bob") === "on",
    updated_by: user.id,
  };
  for (const k of NUMERIC_KEYS) payload[k] = num(formData.get(k));

  const { error } = await supabase
    .from("app_settings")
    .update(payload)
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateQuoteConstants(formData: FormData) {
  const supabase = await createClient();
  const constants: Record<string, number | boolean | string> = {
    quote_exchange_mode: (formData.get("quote_exchange_mode") as string) || "both",
    quote_show_bob: formData.get("quote_show_bob") === "on",
  };
  for (const k of NUMERIC_KEYS) constants[k] = num(formData.get(k));
  const { error } = await supabase.rpc("update_quote_constants", {
    p_constants: constants,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

const stateTable = () => "vehicle_states";
const transTable = () => "vehicle_state_transitions";

export async function createState(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase.from(stateTable()).insert({
    name: s(formData.get("name")) ?? "",
    color: s(formData.get("color")) ?? "#6b7280",
    description: s(formData.get("description")),
    is_initial: formData.get("is_initial") === "on",
    is_final: formData.get("is_final") === "on",
    sort_order: num(formData.get("sort_order")),
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateState(
  id: string,
  patch: {
    name?: string;
    color?: string;
    is_initial?: boolean;
    is_final?: boolean;
    sort_order?: number;
  },
) {
  const supabase = await createClient();
  const { error } = await supabase
    .from(stateTable())
    .update(patch)
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function addTransition(fromStateId: string, toStateId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase.from(transTable()).insert({
    from_state_id: fromStateId,
    to_state_id: toStateId,
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function removeTransition(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from(transTable()).delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}
