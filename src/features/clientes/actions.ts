"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";

function s(v: FormDataEntryValue | null): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
}

function n(v: FormDataEntryValue | null): number | null {
  const t = s(v);
  if (t == null) return null;
  const num = Number(t);
  return Number.isFinite(num) ? num : null;
}

export async function createSale(formData: FormData) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const leadId = s(formData.get("lead_id"));
  const advisorId = s(formData.get("advisor_id"));
  if (!leadId) return { error: "Selecciona un cliente." };
  if (!advisorId) return { error: "Selecciona un asesor vendedor." };

  const { data, error } = await supabase
    .from("sales")
    .insert({
      lead_id: leadId,
      vehicle_id: s(formData.get("vehicle_id")),
      advisor_id: advisorId,
      sale_date: s(formData.get("sale_date")) ?? new Date().toISOString().slice(0, 10),
      sale_price_usd: n(formData.get("sale_price_usd")),
      sale_price_bob: n(formData.get("sale_price_bob")),
      notes: s(formData.get("notes")),
      created_by: profile.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  revalidatePath("/clientes");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true, id: data.id };
}

export async function deleteSale(id: string, leadId: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const { error } = await supabase
    .from("sales")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/clientes");
  revalidatePath(`/leads/${leadId}`);
  return { ok: true };
}
