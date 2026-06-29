import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, BackLink } from "@/components/ui";
import { CatalogItemDetail } from "@/components/catalog/catalog-item-detail";
import type { CatalogCategory, CatalogVehicle, CatalogVehicleImage } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CatalogItemDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const profile = await requireProfile();
  const canManage = profile.role === "admin" || profile.role === "owner";
  const supabase = await createClient();

  const [{ data: vehicle }, { data: categories }, { data: images }] = await Promise.all([
    supabase
      .from("catalog_vehicles")
      .select("*")
      .eq("id", id)
      .maybeSingle<CatalogVehicle>(),
    supabase
      .from("catalog_categories")
      .select("*")
      .order("sort_order")
      .order("name")
      .returns<CatalogCategory[]>(),
    supabase
      .from("catalog_vehicle_images")
      .select("*")
      .eq("catalog_vehicle_id", id)
      .order("sort_order")
      .returns<CatalogVehicleImage[]>(),
  ]);

  if (!vehicle) notFound();

  const category = (categories ?? []).find((c) => c.id === vehicle.category_id);

  return (
    <div className="space-y-6">
      <BackLink
        href={`/catalogo-china/${vehicle.category_id}`}
        label={category?.name ?? "Catálogo"}
      />
      <PageHeader kicker="China · Vehículo" title={vehicle.description} />
      <CatalogItemDetail
        vehicle={vehicle}
        categories={categories ?? []}
        categoryName={category?.name ?? null}
        canManage={canManage}
        images={images ?? []}
      />
    </div>
  );
}
