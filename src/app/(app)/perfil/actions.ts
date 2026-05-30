"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

function s(v: FormDataEntryValue | null): string | null {
  const t = (v as string | null)?.trim();
  return t ? t : null;
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: s(formData.get("full_name")) ?? "",
      phone: s(formData.get("phone")),
      handle: s(formData.get("handle")),
      avatar_url: s(formData.get("avatar_url")),
      bio: s(formData.get("bio")),
      address: s(formData.get("address")),
    })
    .eq("id", user.id);

  if (error) return { error: error.message };
  revalidatePath("/perfil");
  return { ok: true };
}

export async function updateSocial(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "No autenticado" };

  const { error } = await supabase
    .from("profiles")
    .update({
      website: s(formData.get("website")),
      social_fb: s(formData.get("social_fb")),
      social_ig: s(formData.get("social_ig")),
      social_x: s(formData.get("social_x")),
      social_wa: s(formData.get("social_wa")),
      social_yt: s(formData.get("social_yt")),
      social_tiktok: s(formData.get("social_tiktok")),
    })
    .eq("id", user.id);

  if (error) return { error: error.message };
  revalidatePath("/perfil");
  return { ok: true };
}
