import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/features/auth/lib/auth";
import { PageHeader } from "@/components/ui/ui";
import { SalesListView } from "@/features/clientes/components/clientes/sales-list-view";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export type SaleWithRelations = {
  id: string;
  sale_date: string;
  sale_price_usd: number | null;
  sale_price_bob: number | null;
  notes: string | null;
  lead: { id: string; full_name: string } | null;
  vehicle: { id: string; name: string; lot: string } | null;
  advisor: { full_name: string } | null;
};

export default async function ClientesPage() {
  await requireRole("admin", "owner");
  const supabase = await createClient();

  const [{ data: salesRaw }, { data: advisors }] = await Promise.all([
    supabase
      .from("sales")
      .select(
        "id, sale_date, sale_price_usd, sale_price_bob, notes, lead:leads_safe(id, full_name), vehicle:vehicles(id, name, lot), advisor:profiles!sales_advisor_id_fkey(full_name)",
      )
      .is("deleted_at", null)
      .order("sale_date", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("is_active", true)
      .eq("is_blocked", false)
      .order("full_name")
      .returns<Pick<Profile, "id" | "full_name">[]>(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Administración"
        title="Ventas"
        subtitle="Ficha de ventas registradas. Visible solo para admin/owner."
      />
      <SalesListView
        sales={(salesRaw ?? []) as unknown as SaleWithRelations[]}
        advisors={advisors ?? []}
      />
    </div>
  );
}
