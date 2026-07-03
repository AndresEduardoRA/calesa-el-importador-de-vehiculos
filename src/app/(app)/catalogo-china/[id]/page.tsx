import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { getPerspective } from "@/lib/perspective";
import { PageHeader, BackLink } from "@/components/ui";
import { CatalogItemsView } from "@/components/catalog/catalog-items-view";
import type { CatalogCategory, CatalogVehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CatalogCategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireProfile();
  const { role } = await getPerspective();
  const canManage = role === "admin" || role === "owner";
  const supabase = await createClient();

  const [{ data: category }, { data: categories }, { data: vehicles }] =
    await Promise.all([
      supabase
        .from("catalog_categories")
        .select("*")
        .eq("id", id)
        .maybeSingle<CatalogCategory>(),
      supabase
        .from("catalog_categories")
        .select("*")
        .order("sort_order")
        .order("name")
        .returns<CatalogCategory[]>(),
      supabase
        .from("catalog_vehicles")
        .select("*")
        .eq("category_id", id)
        .order("sort_order")
        .returns<CatalogVehicle[]>(),
    ]);

  if (!category) notFound();

  return (
    <div className="space-y-6">
      <BackLink href="/catalogo-china" label="Catálogo" />
      <PageHeader
        kicker="China · Categoría"
        title={category.name}
        subtitle={`${vehicles?.length ?? 0} vehículo(s) en esta categoría.`}
      />
      <CatalogItemsView
        vehicles={vehicles ?? []}
        categories={categories ?? []}
        canManage={canManage}
        defaultCategoryId={category.id}
      />
    </div>
  );
}
