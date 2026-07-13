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
  "quote_special_usa_account",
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

// ── Ayudas estáticas: impuestos por tipo de vehículo ──────────────────────

export async function createTaxVehicleType(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const iceRaw = s(formData.get("ice"));
  const { error } = await supabase.from("tax_vehicle_types").insert({
    label: s(formData.get("label")) ?? "",
    ga: num(formData.get("ga")),
    iva: num(formData.get("iva")),
    ice: iceRaw != null ? Number(iceRaw) : null,
    sort_order: num(formData.get("sort_order")),
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateTaxVehicleType(id: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const iceRaw = s(formData.get("ice"));
  const { error } = await supabase
    .from("tax_vehicle_types")
    .update({
      label: s(formData.get("label")) ?? "",
      ga: num(formData.get("ga")),
      iva: num(formData.get("iva")),
      ice: iceRaw != null ? Number(iceRaw) : null,
      sort_order: num(formData.get("sort_order")),
      is_active: formData.get("is_active") === "on",
      updated_by: user?.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function deleteTaxVehicleType(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("tax_vehicle_types").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

// ── Ayudas estáticas: ICE por año y cilindrada ─────────────────────────────

export async function createTaxIceBracket(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase.from("tax_ice_brackets").insert({
    year_offset: num(formData.get("year_offset")),
    displacement: s(formData.get("displacement")) ?? "",
    ice: num(formData.get("ice")),
    sort_order: num(formData.get("sort_order")),
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateTaxIceBracket(id: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("tax_ice_brackets")
    .update({
      year_offset: num(formData.get("year_offset")),
      displacement: s(formData.get("displacement")) ?? "",
      ice: num(formData.get("ice")),
      sort_order: num(formData.get("sort_order")),
      is_active: formData.get("is_active") === "on",
      updated_by: user?.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function deleteTaxIceBracket(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("tax_ice_brackets").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

// ── Ayudas estáticas: rutas y tarifas de transporte ────────────────────────

export async function updateTransportRoute(id: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const origins = s(formData.get("origins"));
  const { error } = await supabase
    .from("transport_routes")
    .update({
      name: s(formData.get("name")) ?? "",
      origins: origins ? origins.split(",").map((o) => o.trim()).filter(Boolean) : [],
      note: s(formData.get("note")),
      updated_by: user?.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function createTransportRate(routeId: string, formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.from("transport_rates").insert({
    route_id: routeId,
    category: s(formData.get("category")) ?? "",
    office_price: (() => {
      const v = s(formData.get("office_price"));
      return v != null ? Number(v) : null;
    })(),
    client_price: (() => {
      const v = s(formData.get("client_price"));
      return v != null ? Number(v) : null;
    })(),
    sort_order: num(formData.get("sort_order")),
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateTransportRate(id: string, formData: FormData) {
  const supabase = await createClient();
  const officeRaw = s(formData.get("office_price"));
  const clientRaw = s(formData.get("client_price"));
  const { error } = await supabase
    .from("transport_rates")
    .update({
      category: s(formData.get("category")) ?? "",
      office_price: officeRaw != null ? Number(officeRaw) : null,
      client_price: clientRaw != null ? Number(clientRaw) : null,
      sort_order: num(formData.get("sort_order")),
      is_active: formData.get("is_active") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function deleteTransportRate(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("transport_rates").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

// ── Links de ayuda globales (owner_id NULL; la RLS limita la escritura a admin/owner) ──

function normUrl(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export async function createGlobalHelpLink(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const url = s(formData.get("url"));
  const { error } = await supabase.from("help_links").insert({
    name: s(formData.get("name")) ?? "",
    url: url ? normUrl(url) : "",
    sort_order: num(formData.get("sort_order")),
    owner_id: null,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function updateGlobalHelpLink(id: string, formData: FormData) {
  const supabase = await createClient();
  const url = s(formData.get("url"));
  const { error } = await supabase
    .from("help_links")
    .update({
      name: s(formData.get("name")) ?? "",
      url: url ? normUrl(url) : "",
      sort_order: num(formData.get("sort_order")),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}

export async function deleteGlobalHelpLink(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("help_links").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  return { ok: true };
}
