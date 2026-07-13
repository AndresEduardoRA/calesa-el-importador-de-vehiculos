"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, ShoppingBag, Car, User2 } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/ui";
import { fmtUsd, fmtBob, fmtDate } from "@/lib/utils";
import { deleteSale } from "@/features/clientes/actions";
import { RegisterSaleModal } from "./register-sale-modal";
import type { Profile } from "@/types/database";
import type { SaleWithRelations } from "@/app/(dashboard)/clientes/page";

export function SalesListView({
  sales,
  advisors,
}: {
  sales: SaleWithRelations[];
  advisors: Pick<Profile, "id" | "full_name">[];
}) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [advisorFilter, setAdvisorFilter] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      advisorFilter
        ? sales.filter((s) => s.advisor?.full_name === advisorFilter)
        : sales,
    [sales, advisorFilter],
  );

  async function remove(id: string, leadId: string | undefined) {
    if (!leadId) return;
    if (!confirm("¿Eliminar esta venta?")) return;
    setBusyId(id);
    const res = await deleteSale(id, leadId);
    setBusyId(null);
    if (res.error) return toast.error(res.error);
    toast.success("Venta eliminada");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={advisorFilter}
          onChange={(e) => setAdvisorFilter(e.target.value)}
          className="select w-auto text-sm"
        >
          <option value="">Todos los asesores</option>
          {advisors.map((a) => (
            <option key={a.id} value={a.full_name}>
              {a.full_name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="btn btn-copper btn-sm ml-auto"
        >
          <Plus size={14} /> Registrar venta
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<ShoppingBag size={32} />} title="Sin ventas registradas" />
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => (
            <Card key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {s.lead ? (
                    <Link
                      href={`/leads/${s.lead.id}`}
                      className="flex items-center gap-1 font-semibold hover:text-(--color-copper)"
                    >
                      <User2 size={13} /> {s.lead.full_name}
                    </Link>
                  ) : (
                    <span className="text-(--color-ink-faint) italic">Cliente eliminado</span>
                  )}
                  {s.vehicle && (
                    <Link
                      href={`/vehiculos/${s.vehicle.id}`}
                      className="flex items-center gap-1 text-sm text-(--color-ink-soft) hover:text-(--color-copper)"
                    >
                      <Car size={12} /> {s.vehicle.name} · Lote {s.vehicle.lot}
                    </Link>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                  {fmtDate(s.sale_date)}
                  {s.advisor?.full_name ? ` · Asesor: ${s.advisor.full_name}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <div className="text-right">
                  {s.sale_price_usd != null && (
                    <p className="text-sm font-semibold tabular-nums">{fmtUsd(s.sale_price_usd)}</p>
                  )}
                  {s.sale_price_bob != null && (
                    <p className="text-xs text-(--color-ink-soft) tabular-nums">{fmtBob(s.sale_price_bob)}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => remove(s.id, s.lead?.id)}
                  disabled={busyId === s.id}
                  className="btn btn-icon btn-icon-danger"
                  title="Eliminar"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <RegisterSaleModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        advisors={advisors}
      />
    </div>
  );
}
