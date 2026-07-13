"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, ShoppingBag, Trash2, Car } from "lucide-react";
import { fmtUsd, fmtBob, fmtDate } from "@/lib/utils";
import { deleteSale } from "@/features/clientes/actions";
import { RegisterSaleModal } from "../../clientes/components/clientes/register-sale-modal";
import type { Profile } from "@/types/database";

type LeadSale = {
  id: string;
  sale_date: string;
  sale_price_usd: number | null;
  sale_price_bob: number | null;
  vehicle: { id: string; name: string; lot: string } | null;
  advisor: { full_name: string } | null;
};

export function LeadSalesPanel({
  leadId,
  leadName,
  sales,
  advisors,
  canManage,
}: {
  leadId: string;
  leadName: string;
  sales: LeadSale[];
  advisors: Pick<Profile, "id" | "full_name">[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function remove(id: string) {
    if (!confirm("¿Eliminar esta venta?")) return;
    setBusyId(id);
    const res = await deleteSale(id, leadId);
    setBusyId(null);
    if (res.error) return toast.error(res.error);
    toast.success("Venta eliminada");
    router.refresh();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="flex items-center gap-2 font-semibold">
          <ShoppingBag size={16} className="text-(--color-copper)" />
          Ventas
          {sales.length > 0 && (
            <span className="rounded-full bg-(--color-surface-3) px-2 py-0.5 text-xs text-(--color-ink-soft)">
              {sales.length}
            </span>
          )}
        </h2>
        {canManage && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={13} /> Registrar venta
          </button>
        )}
      </div>

      {sales.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint)">Sin ventas registradas.</p>
      ) : (
        <ul className="space-y-2">
          {sales.map((s) => (
            <li
              key={s.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {fmtDate(s.sale_date)}
                  {s.advisor?.full_name ? ` · ${s.advisor.full_name}` : ""}
                </p>
                {s.vehicle && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-(--color-ink-faint)">
                    <Car size={11} /> {s.vehicle.name} · Lote {s.vehicle.lot}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <div className="text-right">
                  {s.sale_price_usd != null && (
                    <p className="text-sm font-semibold tabular-nums">{fmtUsd(s.sale_price_usd)}</p>
                  )}
                  {s.sale_price_bob != null && (
                    <p className="text-xs text-(--color-ink-soft) tabular-nums">{fmtBob(s.sale_price_bob)}</p>
                  )}
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    disabled={busyId === s.id}
                    className="btn btn-icon btn-icon-danger"
                    title="Eliminar"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <RegisterSaleModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          lockedLead={{ id: leadId, name: leadName }}
          advisors={advisors}
        />
      )}
    </div>
  );
}
