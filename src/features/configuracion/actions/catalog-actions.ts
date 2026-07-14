"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";
import { CATALOG_BUCKET, catalogPathFromPublicUrl } from "@/lib/catalog-images";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Borrado seguro de huérfanos: elimina del bucket sólo los objetos cuyas URLs
 * ya no referencia NINGÚN catalog_vehicle_images. Nunca borra al reemplazar sin
 * verificar. Las URLs de Copart (fuera del bucket) se ignoran.
 */
async function cleanupOrphanCatalogObjects(supabase: ServerClient, urls: string[]) {
  const seen = new Set<string>();
  for (const url of urls) {
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const path = catalogPathFromPublicUrl(url);
    if (!path) continue; // URL externa (Copart) o formato desconocido: no tocar.
    const { count } = await supabase
      .from("catalog_vehicle_images")
      .select("id", { count: "exact", head: true })
      .eq("url", url);
    if ((count ?? 0) === 0) {
      await supabase.storage.from(CATALOG_BUCKET).remove([path]);
    }
  }
}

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

  const { data: row } = await supabase
    .from("catalog_vehicle_images")
    .select("url")
    .eq("id", id)
    .single();

  const { error } = await supabase.from("catalog_vehicle_images").delete().eq("id", id);
  if (error) return { error: error.message };

  // Borrado seguro: elimina el objeto sólo si ya nadie lo referencia.
  if (row?.url) await cleanupOrphanCatalogObjects(supabase, [row.url]);

  revalidatePath("/catalogo-china");
  return { ok: true };
}

/**
 * Sincroniza las imágenes de un vehículo de catálogo con la lista final ordenada
 * (commit al guardar). Reemplaza las filas por `orderedUrls` (sort_order = índice)
 * y limpia del bucket los objetos que dejaron de estar referenciados.
 */
export async function syncCatalogImages(vehicleId: string, orderedUrls: string[]) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const { data: current } = await supabase
    .from("catalog_vehicle_images")
    .select("url")
    .eq("catalog_vehicle_id", vehicleId);
  const currentUrls = (current ?? []).map((r) => r.url);

  const clean = orderedUrls.filter(Boolean);

  const { error: delErr } = await supabase
    .from("catalog_vehicle_images")
    .delete()
    .eq("catalog_vehicle_id", vehicleId);
  if (delErr) return { error: delErr.message };

  if (clean.length > 0) {
    const rows = clean.map((url, idx) => ({
      catalog_vehicle_id: vehicleId,
      url,
      sort_order: idx,
    }));
    const { error: insErr } = await supabase.from("catalog_vehicle_images").insert(rows);
    if (insErr) return { error: insErr.message };
  }

  const removed = currentUrls.filter((u) => !clean.includes(u));
  if (removed.length > 0) await cleanupOrphanCatalogObjects(supabase, removed);

  revalidatePath("/configuracion");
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
