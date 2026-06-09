"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function reportQuote(quoteId: string, reason: string | null) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_quote", {
    p_quote_id: quoteId,
    ...(reason ? { p_reason: reason } : {}),
  });
  if (error) return { error: error.message };
  revalidatePath("/cotizaciones");
  return { ok: true };
}

// Requires migration_quote_management.sql applied in Supabase.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rpc = (supabase: any, name: string, args: Record<string, unknown>) =>
  supabase.rpc(name, args) as Promise<{ error: { message: string } | null }>;

export async function hideQuote(quoteId: string) {
  const supabase = await createClient();
  const { error } = await rpc(supabase, "set_quote_status", {
    p_quote_id: quoteId,
    p_status: "hidden",
  });
  if (error) return { error: error.message };
  revalidatePath("/cotizaciones");
  return { ok: true };
}

export async function invalidateQuote(quoteId: string) {
  const supabase = await createClient();
  const { error } = await rpc(supabase, "set_quote_status", {
    p_quote_id: quoteId,
    p_status: "invalid",
  });
  if (error) return { error: error.message };
  revalidatePath("/cotizaciones");
  return { ok: true };
}

export async function deleteQuote(quoteId: string) {
  const supabase = await createClient();
  const { error } = await rpc(supabase, "delete_quote", {
    p_quote_id: quoteId,
  });
  if (error) return { error: error.message };
  revalidatePath("/cotizaciones");
  return { ok: true };
}
