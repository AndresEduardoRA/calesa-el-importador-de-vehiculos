import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { PageHeader, BackLink } from "@/components/ui";
import { CatalogItemsView } from "@/components/catalog/catalog-items-view";
import type { CatalogCategory, CatalogVehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CatalogItemsPage() {
  await requireProfile();
  const { role } = await getPerspective();
  const canManage = role === "admin" || role === "owner";
  const supabase = await createClient();

  const [{ data: categories }, { data: vehicles }] = await Promise.all([
    supabase
      .from("catalog_categories")
      .select("*")
      .order("sort_order")
      .order("name")
      .returns<CatalogCategory[]>(),
    supabase
      .from("catalog_vehicles")
      .select("*")
      .order("sort_order")
      .returns<CatalogVehicle[]>(),
  ]);

  return (
    <div className="space-y-6">
      <BackLink href="/catalogo-china" label="Catálogo" />
      <PageHeader
        kicker="China · Catálogo"
        title="Todos los vehículos"
        subtitle="Busca en todo el catálogo y cotiza directamente."
      />
      <CatalogItemsView
        vehicles={vehicles ?? []}
        categories={categories ?? []}
        canManage={canManage}
        showCategoryFilter
      />
    </div>
  );
}
