import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { PageHeader } from "@/components/ui/ui";
import { CatalogCategoriesView } from "@/features/cotizaciones/components/catalog/catalog-categories-view";
import type { CatalogCategory, CatalogVehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CatalogoPage() {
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
      .select("id, category_id")
      .returns<Pick<CatalogVehicle, "id" | "category_id">[]>(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="China"
        title="Catálogo"
        subtitle={
          canManage
            ? "Categorías del catálogo China. Crea, edita y organiza los ítems."
            : "Categorías del catálogo China. Abre una categoría y cotiza un vehículo."
        }
      />
      <CatalogCategoriesView
        categories={categories ?? []}
        vehicles={vehicles ?? []}
        canManage={canManage}
      />
    </div>
  );
}
