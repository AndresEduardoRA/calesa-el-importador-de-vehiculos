import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import { BackLink } from "@/components/ui/ui";
import { ContactCompanyDetail } from "@/features/contactos/components/contacts/contact-company-detail";
import type { ContactCategory, ContactCompany, ContactPerson, Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export type ContactPersonWithCategories = ContactPerson & {
  categories: { id: string; name: string }[];
  profile_name: string | null;
};

export default async function ContactCompanyDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireRole("admin", "owner");
  const { role } = await getPerspective();
  const canManage = role === "admin" || role === "owner";
  const supabase = await createClient();

  const [{ data: company }, { data: companyCats }, { data: peopleRaw }, { data: categories }] =
    await Promise.all([
      supabase
        .from("contact_companies")
        .select("*")
        .eq("id", id)
        .maybeSingle<ContactCompany>(),
      supabase
        .from("contact_company_categories")
        .select("category:contact_categories(id,name)")
        .eq("company_id", id),
      supabase
        .from("contact_people")
        .select(
          "*, categories:contact_person_categories(category:contact_categories(id,name)), profile:profiles(full_name)",
        )
        .eq("company_id", id)
        .order("sort_order")
        .order("full_name"),
      supabase
        .from("contact_categories")
        .select("*")
        .eq("is_active", true)
        .order("sort_order")
        .returns<ContactCategory[]>(),
    ]);

  if (!company) notFound();

  const companyCategories = (companyCats ?? [])
    .map((r) => (r as unknown as { category: { id: string; name: string } | null }).category)
    .filter((c): c is { id: string; name: string } => c != null);

  const people: ContactPersonWithCategories[] = (peopleRaw ?? []).map((p) => {
    const row = p as unknown as {
      categories: { category: { id: string; name: string } | null }[];
      profile: { full_name: string } | null;
    };
    return {
      ...(p as ContactPerson),
      categories: (row.categories ?? [])
        .map((r) => r.category)
        .filter((c): c is { id: string; name: string } => c != null),
      profile_name: row.profile?.full_name ?? null,
    };
  });

  // Selector de usuarios del sistema para enlazar personas (opcional).
  const { data: profs } = await supabase
    .from("profiles")
    .select("id, full_name")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .order("full_name")
    .returns<Pick<Profile, "id" | "full_name">[]>();

  return (
    <div className="space-y-6">
      <BackLink href="/contactos" label="Directorio de contactos" />
      <ContactCompanyDetail
        company={company}
        companyCategories={companyCategories}
        people={people}
        categories={categories ?? []}
        profiles={profs ?? []}
        canManage={canManage}
      />
    </div>
  );
}
