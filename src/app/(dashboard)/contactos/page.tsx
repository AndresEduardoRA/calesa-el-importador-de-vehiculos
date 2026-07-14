import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import { PageHeader } from "@/components/ui/ui";
import { ContactsCompaniesView } from "@/features/contactos/components/contacts/contacts-companies-view";
import type { ContactCategory, ContactCompany } from "@/types/database";

export const dynamic = "force-dynamic";

export type ContactCompanyWithCategories = ContactCompany & {
  categories: { id: string; name: string }[];
};

export default async function ContactosPage() {
  await requireRole("admin", "owner");
  const { role } = await getPerspective();
  const canManage = role === "admin" || role === "owner";
  const supabase = await createClient();

  const [{ data: companiesRaw }, { data: categories }] = await Promise.all([
    supabase
      .from("contact_companies")
      .select(
        "*, categories:contact_company_categories(category:contact_categories(id,name))",
      )
      .order("name"),
    supabase
      .from("contact_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order")
      .returns<ContactCategory[]>(),
  ]);

  const companies: ContactCompanyWithCategories[] = (companiesRaw ?? []).map((c) => ({
    ...c,
    categories: (
      (c as unknown as {
        categories: { category: { id: string; name: string } | null }[];
      }).categories ?? []
    )
      .map((row) => row.category)
      .filter((cat): cat is { id: string; name: string } => cat != null),
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Directorio"
        title="Contactos"
        subtitle="Proveedores, talleres e intermediarios. Visible solo para admin/owner."
      />
      <ContactsCompaniesView
        companies={companies}
        categories={categories ?? []}
        canManage={canManage}
      />
    </div>
  );
}
