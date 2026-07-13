"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Search, Calculator, ImageOff } from "lucide-react";
import { fmtUsd } from "@/lib/utils";
import { useLive } from "@/features/live/components/live-provider";
import { CatalogVehicleModal } from "@/features/cotizaciones/components/catalog/catalog-vehicle-modal";
import { deleteVehicle } from "@/features/configuracion/actions/catalog-actions";
import type {
  CatalogCategory,
  CatalogVehicle,
  CatalogVehicleImage,
} from "@/types/database";

/**
 * Vehículo de catálogo con su imagen principal embebida (la de menor
 * sort_order en catalog_vehicle_images; las queries limitan a 1 por vehículo).
 */
export type CatalogVehicleCard = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, "url">[];
};

/** URL del wizard China prellenado desde un ítem del catálogo. */
export function cotizarHref(v: CatalogVehicle): string {
  const params = new URLSearchParams({ source: "china" });
  params.set("catalog_vehicle_id", v.id);
  if (v.description) params.set("title", v.description);
  if (v.purchase_price_china != null)
    params.set("purchase_china", String(v.purchase_price_china));
  return `/cotizaciones/nuevo?${params.toString()}`;
}

export function CatalogItemsView({
  vehicles,
  categories,
  canManage,
  defaultCategoryId,
  showCategoryFilter = false,
}: {
  vehicles: CatalogVehicleCard[];
  categories: CatalogCategory[];
  canManage: boolean;
  defaultCategoryId?: string;
  /** Muestra un filtro por categoría y la categoría en cada tarjeta. */
  showCategoryFilter?: boolean;
}) {
  const router = useRouter();
  const live = useLive();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("");
  const [modal, setModal] = useState<{
    open: boolean;
    vehicle: CatalogVehicle | null;
  }>({ open: false, vehicle: null });

  const categoryName = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) map.set(c.id, c.name);
    return map;
  }, [categories]);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      vehicles.filter((v) => {
        if (categoryFilter && v.category_id !== categoryFilter) return false;
        if (!q) return true;
        return (
          v.description.toLowerCase().includes(q) ||
          (v.model ?? "").toLowerCase().includes(q)
        );
      }),
    [vehicles, q, categoryFilter],
  );

  async function remove(v: CatalogVehicle) {
    if (!confirm(`¿Eliminar "${v.description}"?`)) return;
    const res = await deleteVehicle(v.id);
    if (res.error) return toast.error(res.error);
    toast.success("Vehículo eliminado");
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-60 flex-1">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-ink-faint)"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar vehículo por nombre o modelo…"
            className="input w-full pl-9 text-sm"
          />
        </div>
        {showCategoryFilter && (
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="select w-auto text-sm"
          >
            <option value="">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
        {canManage && (
          <button
            type="button"
            onClick={() => setModal({ open: true, vehicle: null })}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={14} /> Nuevo vehículo
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map((v) => (
          <div key={v.id} className="card flex flex-col gap-3 p-4">
            <Link href={`/catalogo-china/items/${v.id}`} className="min-w-0">
              {v.images[0]?.url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={v.images[0].url}
                  alt={v.description}
                  className="mb-2 aspect-video w-full rounded-lg border border-(--color-line) object-cover"
                />
              ) : (
                <div className="mb-2 flex aspect-video w-full items-center justify-center gap-2 rounded-lg bg-(--color-surface-3) text-(--color-ink-faint)">
                  <ImageOff size={18} />
                  <span className="text-xs">Sin imagen</span>
                </div>
              )}
              <p className="truncate font-medium hover:text-(--color-copper)">
                {v.description}
              </p>
              <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                {v.purchase_price_china != null
                  ? `Compra China: ${fmtUsd(v.purchase_price_china, live)}`
                  : "Sin precio"}
                {v.condition === "new" && " · Nuevo"}
                {v.condition === "used" && " · Usado"}
                {!v.is_active && " · Inactivo"}
                {showCategoryFilter &&
                  categoryName.get(v.category_id) &&
                  ` · ${categoryName.get(v.category_id)}`}
              </p>
            </Link>

            <div className="mt-auto flex items-center gap-2">
              <Link href={cotizarHref(v)} className="btn btn-copper btn-sm">
                <Calculator size={13} /> Cotizar
              </Link>
              {canManage && (
                <>
                  <button
                    type="button"
                    onClick={() => setModal({ open: true, vehicle: v })}
                    className="btn btn-ghost btn-sm"
                  >
                    <Pencil size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(v)}
                    className="btn btn-ghost btn-sm text-(--color-rust)"
                  >
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {filtered.length === 0 && (
        <p className="text-sm text-(--color-ink-faint)">
          {vehicles.length === 0
            ? "No hay vehículos en esta vista."
            : "Sin vehículos que coincidan con la búsqueda."}
        </p>
      )}

      {canManage && modal.open && (
        <CatalogVehicleModal
          key={modal.vehicle?.id ?? "new"}
          open
          onClose={() => setModal({ open: false, vehicle: null })}
          categories={categories}
          defaultCategoryId={modal.vehicle?.category_id ?? defaultCategoryId}
          vehicle={modal.vehicle}
        />
      )}
    </div>
  );
}
