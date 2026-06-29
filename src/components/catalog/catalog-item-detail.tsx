"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Calculator, Pencil, Trash2 } from "lucide-react";
import { fmtUsd } from "@/lib/utils";
import { CatalogVehicleModal } from "@/components/catalog/catalog-vehicle-modal";
import { cotizarHref } from "@/components/catalog/catalog-items-view";
import { deleteVehicle } from "@/app/(app)/configuracion/catalog-actions";
import type { CatalogCategory, CatalogVehicle } from "@/types/database";

export function CatalogItemDetail({
  vehicle,
  categories,
  categoryName,
  canManage,
}: {
  vehicle: CatalogVehicle;
  categories: CatalogCategory[];
  categoryName: string | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);

  async function remove() {
    if (!confirm(`¿Eliminar "${vehicle.description}"?`)) return;
    const res = await deleteVehicle(vehicle.id);
    if (res.error) return toast.error(res.error);
    toast.success("Vehículo eliminado");
    router.push(`/catalogo-china/${vehicle.category_id}`);
  }

  const rows: { label: string; value: string }[] = [
    {
      label: "Compra China",
      value:
        vehicle.purchase_price_china != null
          ? fmtUsd(vehicle.purchase_price_china)
          : "—",
    },
    { label: "FOB", value: vehicle.fob_usd != null ? fmtUsd(vehicle.fob_usd) : "—" },
    { label: "Modelo", value: vehicle.model || "—" },
    {
      label: "Condición",
      value:
        vehicle.condition === "new"
          ? "Nuevo"
          : vehicle.condition === "used"
            ? "Usado"
            : "—",
    },
    { label: "Dimensiones", value: vehicle.dimensions || "—" },
    {
      label: "Cantidad / 40HQ",
      value: vehicle.qty_per_40hq != null ? String(vehicle.qty_per_40hq) : "—",
    },
    { label: "Categoría", value: categoryName ?? "—" },
  ];

  return (
    <div className="space-y-4">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">{vehicle.description}</h2>
            {!vehicle.is_active && (
              <span className="badge badge-rust mt-1 text-[11px]">Inactivo</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link href={cotizarHref(vehicle)} className="btn btn-copper btn-sm">
              <Calculator size={14} /> Cotizar
            </Link>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="btn btn-ghost btn-sm"
                >
                  <Pencil size={14} /> Editar
                </button>
                <button
                  type="button"
                  onClick={remove}
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                >
                  <Trash2 size={14} />
                </button>
              </>
            )}
          </div>
        </div>

        <dl className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.label} className="flex justify-between gap-3 border-b border-(--color-line) pb-2">
              <dt className="text-sm text-(--color-ink-soft)">{r.label}</dt>
              <dd className="text-sm font-medium tabular-nums">{r.value}</dd>
            </div>
          ))}
        </dl>

        {vehicle.note && (
          <p className="mt-4 whitespace-pre-line text-sm text-(--color-ink-soft)">
            {vehicle.note}
          </p>
        )}
      </div>

      {canManage && editing && (
        <CatalogVehicleModal
          open
          onClose={() => setEditing(false)}
          categories={categories}
          defaultCategoryId={vehicle.category_id}
          vehicle={vehicle}
        />
      )}
    </div>
  );
}
