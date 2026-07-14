import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/features/auth/lib/auth";
import { getPerspective } from "@/features/live/lib/perspective";
import { PageHeader, BackLink } from "@/components/ui/ui";
import {
  CatalogItemsView,
  type CatalogVehicleCard,
} from "@/features/cotizaciones/components/catalog/catalog-items-view";
import type { CatalogCategory } from "@/types/database";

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
      // Portada: solo la imagen de menor sort_order por vehículo (1 query, sin N+1).
      supabase
        .from("catalog_vehicles")
        .select("*, images:catalog_vehicle_images(url)")
        .eq("category_id", id)
        .order("sort_order")
        .order("sort_order", { referencedTable: "catalog_vehicle_images" })
        .limit(1, { referencedTable: "catalog_vehicle_images" })
        .returns<CatalogVehicleCard[]>(),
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
