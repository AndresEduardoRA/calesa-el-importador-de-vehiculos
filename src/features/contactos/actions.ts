"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";

// El gating por rol aquí es de UX; la seguridad real la aplica RLS.

function s(v: FormDataEntryValue | null): string | null {
  if (v == null) return null;
  const t = String(v).trim();
  return t === "" ? null : t;
}

async function syncCategories(
  table: "contact_company_categories" | "contact_person_categories",
  fkColumn: "company_id" | "person_id",
  fkId: string,
  categoryIds: string[],
) {
  const supabase = await createClient();
  await supabase.from(table).delete().eq(fkColumn, fkId);
  if (categoryIds.length > 0) {
    await supabase
      .from(table)
      .insert(categoryIds.map((category_id) => ({ [fkColumn]: fkId, category_id })));
  }
}

// ── Empresas ──────────────────────────────────────────────────────────────

export async function createContactCompany(formData: FormData) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();

  const name = s(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio." };

  const { data, error } = await supabase
    .from("contact_companies")
    .insert({
      name,
      relation: s(formData.get("relation")),
      city: s(formData.get("city")),
      country: s(formData.get("country")) ?? "Bolivia",
      address: s(formData.get("address")),
      phone: s(formData.get("phone")),
      email: s(formData.get("email")),
      notes: s(formData.get("notes")),
      visibility: s(formData.get("visibility")) ?? "private",
      owner_id: profile.id,
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const categoryIds = formData.getAll("category_ids").map(String);
  await syncCategories("contact_company_categories", "company_id", data.id, categoryIds);

  revalidatePath("/contactos");
  return { ok: true, id: data.id };
}

export async function updateContactCompany(id: string, formData: FormData) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const name = s(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio." };

  const { error } = await supabase
    .from("contact_companies")
    .update({
      name,
      relation: s(formData.get("relation")),
      city: s(formData.get("city")),
      country: s(formData.get("country")) ?? "Bolivia",
      address: s(formData.get("address")),
      phone: s(formData.get("phone")),
      email: s(formData.get("email")),
      notes: s(formData.get("notes")),
      visibility: s(formData.get("visibility")) ?? "private",
      updated_by: user?.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };

  const categoryIds = formData.getAll("category_ids").map(String);
  await syncCategories("contact_company_categories", "company_id", id, categoryIds);

  revalidatePath("/contactos");
  revalidatePath(`/contactos/${id}`);
  return { ok: true };
}

export async function deleteContactCompany(id: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const { error } = await supabase.from("contact_companies").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/contactos");
  return { ok: true };
}

// ── Personas / encargados ────────────────────────────────────────────────

export async function createContactPerson(companyId: string, formData: FormData) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const fullName = s(formData.get("full_name"));
  if (!fullName) return { error: "El nombre es obligatorio." };

  const { data, error } = await supabase
    .from("contact_people")
    .insert({
      company_id: companyId,
      full_name: fullName,
      position: s(formData.get("position")),
      relation: s(formData.get("relation")),
      phone: s(formData.get("phone")),
      email: s(formData.get("email")),
      profile_id: s(formData.get("profile_id")),
      notes: s(formData.get("notes")),
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  const categoryIds = formData.getAll("category_ids").map(String);
  await syncCategories("contact_person_categories", "person_id", data.id, categoryIds);

  revalidatePath(`/contactos/${companyId}`);
  return { ok: true, id: data.id };
}

export async function updateContactPerson(
  id: string,
  companyId: string,
  formData: FormData,
) {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const fullName = s(formData.get("full_name"));
  if (!fullName) return { error: "El nombre es obligatorio." };

  const { error } = await supabase
    .from("contact_people")
    .update({
      full_name: fullName,
      position: s(formData.get("position")),
      relation: s(formData.get("relation")),
      phone: s(formData.get("phone")),
      email: s(formData.get("email")),
      profile_id: s(formData.get("profile_id")),
      notes: s(formData.get("notes")),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };

  const categoryIds = formData.getAll("category_ids").map(String);
  await syncCategories("contact_person_categories", "person_id", id, categoryIds);

  revalidatePath(`/contactos/${companyId}`);
  return { ok: true };
}

export async function deleteContactPerson(id: string, companyId: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const { error } = await supabase.from("contact_people").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidatePath(`/contactos/${companyId}`);
  return { ok: true };
}

// ── Catálogo de áreas (contact_categories) ───────────────────────────────

export async function createContactCategory(formData: FormData) {
  const profile = await requireRole("admin", "owner");
  const supabase = await createClient();
  const name = s(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio." };

  const { error } = await supabase.from("contact_categories").insert({
    name,
    description: s(formData.get("description")),
    sort_order: Number(formData.get("sort_order")) || 0,
    created_by: profile.id,
  });
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/contactos");
  return { ok: true };
}

export async function updateContactCategory(id: string, formData: FormData) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const name = s(formData.get("name"));
  if (!name) return { error: "El nombre es obligatorio." };

  const { error } = await supabase
    .from("contact_categories")
    .update({
      name,
      description: s(formData.get("description")),
      sort_order: Number(formData.get("sort_order")) || 0,
      is_active: formData.get("is_active") === "on",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/configuracion");
  revalidatePath("/contactos");
  return { ok: true };
}

export async function deleteContactCategory(id: string) {
  await requireRole("admin", "owner");
  const supabase = await createClient();
  const { error } = await supabase.from("contact_categories").delete().eq("id", id);
  if (error) {
    if (error.code === "23503") {
      return {
        error:
          "No puedes borrar esta área porque está asignada a empresas o personas.",
      };
    }
    return { error: error.message };
  }
  revalidatePath("/configuracion");
  revalidatePath("/contactos");
  return { ok: true };
}
