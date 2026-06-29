"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";

// El gating por rol aquí es de UX; la seguridad real la aplica RLS.

// ── Categorías ──────────────────────────────────────────────────────────────

type CategoryPayload = {
  name: string;
  description?: string | null;
  sort_order?: number;
  is_active?: boolean;
};

export async function createCategory(payload: CategoryPayload) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase.from("catalog_categories").insert({
    name: payload.name,
    description: payload.description ?? null,
    sort_order: payload.sort_order ?? 0,
    is_active: payload.is_active ?? true,
    created_by: profile.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true };
}

export async function updateCategory(id: string, payload: Partial<CategoryPayload>) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase
    .from("catalog_categories")
    .update({ ...payload, updated_by: profile.id, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true };
}

export async function deleteCategory(id: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase.from("catalog_categories").delete().eq("id", id);
  if (error) {
    // La FK es RESTRICT: una categoría con vehículos no se puede borrar.
    if (error.code === "23503") {
      return {
        error:
          "No puedes borrar esta categoría porque tiene vehículos. Mueve o elimina primero sus vehículos.",
      };
    }
    return { error: error.message };
  }
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true };
}

// ── Vehículos ────────────────────────────────────────────────────────────────

type VehiclePayload = {
  category_id: string;
  description: string;
  model?: string | null;
  fob_usd?: number | null;
  purchase_price_china?: number | null;
  dimensions?: string | null;
  qty_per_40hq?: number | null;
  condition?: "new" | "used" | null;
  year?: number | null;
  fuel_type?: "gasoline" | "hybrid" | "plugin_hybrid" | "diesel" | "electric" | "other" | null;
  custom_fields?: Record<string, string> | null;
  note?: string | null;
  is_active?: boolean;
  sort_order?: number;
};

export async function createVehicle(payload: VehiclePayload) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("catalog_vehicles")
    .insert({
      category_id: payload.category_id,
      description: payload.description,
      model: payload.model ?? null,
      fob_usd: payload.fob_usd ?? null,
      purchase_price_china: payload.purchase_price_china ?? null,
      dimensions: payload.dimensions ?? null,
      qty_per_40hq: payload.qty_per_40hq ?? null,
      condition: payload.condition ?? null,
      year: payload.year ?? null,
      fuel_type: payload.fuel_type ?? null,
      custom_fields: payload.custom_fields ?? null,
      note: payload.note ?? null,
      is_active: payload.is_active ?? true,
      sort_order: payload.sort_order ?? 0,
      created_by: profile.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true, id: data.id };
}

export async function updateVehicle(id: string, payload: Partial<VehiclePayload>) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase
    .from("catalog_vehicles")
    .update({ ...payload, updated_by: profile.id, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true };
}

export async function deleteVehicle(id: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase.from("catalog_vehicles").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/catalogo-china");
  return { ok: true };
}

// ── Imágenes de vehículos de catálogo ────────────────────────────────────────

export async function addCatalogImage(vehicleId: string, url: string, sortOrder: number) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase.from("catalog_vehicle_images").insert({
    catalog_vehicle_id: vehicleId,
    url,
    sort_order: sortOrder,
  });
  if (error) return { error: error.message };
  revalidatePath("/catalogo-china");
  return { ok: true };
}

export async function deleteCatalogImage(id: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const { error } = await supabase.from("catalog_vehicle_images").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/catalogo-china");
  return { ok: true };
}

export async function reorderCatalogImages(updates: { id: string; sort_order: number }[]) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const results = await Promise.all(
    updates.map(({ id, sort_order }) =>
      supabase.from("catalog_vehicle_images").update({ sort_order }).eq("id", id),
    ),
  );
  const err = results.find((r) => r.error);
  if (err?.error) return { error: err.error.message };
  revalidatePath("/catalogo-china");
  return { ok: true };
}
