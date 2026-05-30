"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createClientSession } from "@/lib/client-session";

function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) return digits;
  if (digits.length === 11 && digits.startsWith("591")) return digits.slice(3);
  if (digits.length === 10 && digits.startsWith("0")) return digits.slice(1);
  return null;
}

export async function authenticateClient(formData: FormData) {
  const rawPhone = (formData.get("phone") as string | null)?.trim() ?? "";
  const password = (formData.get("password") as string | null)?.trim() ?? "";

  if (!rawPhone || !password) {
    return { error: "Teléfono y contraseña son requeridos." };
  }

  const phone = normalizePhone(rawPhone);
  if (!phone) {
    return {
      error:
        "Número de teléfono inválido. Usa 8 dígitos o formato +591 XXXXXXXX.",
    };
  }

  if (password.length < 6) {
    return { error: "La contraseña debe tener al menos 6 caracteres." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("authenticate_lead", {
    p_phone: phone,
    p_password: password,
  });

  if (error || !data) {
    return { error: "Teléfono o contraseña incorrectos." };
  }

  await createClientSession(data as string);
  redirect("/cliente");
}
