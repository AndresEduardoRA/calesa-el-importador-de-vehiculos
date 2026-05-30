"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim();
  return t ? t : null;
}

export async function createEvent(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase.from("events").insert({
    title: s(formData.get("title")) ?? "",
    description: s(formData.get("description")),
    starts_at: s(formData.get("starts_at")) ?? new Date().toISOString(),
    ends_at: s(formData.get("ends_at")),
    location: s(formData.get("location")),
    created_by: user.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/agenda");
  return { ok: true };
}

export async function setEventStatus(
  id: string,
  status: "pending" | "completed" | "cancelled",
) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ status })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/agenda");
  return { ok: true };
}

export async function deleteEvent(id: string) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("events")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/agenda");
  return { ok: true };
}
