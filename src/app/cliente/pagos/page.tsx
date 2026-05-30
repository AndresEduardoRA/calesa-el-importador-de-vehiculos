import { redirect } from "next/navigation";
import { getClientSession } from "@/lib/client-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmptyState } from "@/components/ui";
import { fmtUsd, fmtBob, paymentMethodLabel } from "@/lib/utils";
import { fmtDate } from "@/lib/dates";
import { CreditCard, CheckCircle2, Clock } from "lucide-react";
import type { VehiclePayment } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClientePagosPage() {
  const session = await getClientSession();
  if (!session) redirect("/auth/login?reason=expired");

  const supabase = createAdminClient();

  const { data: payments } = await supabase
    .from("vehicle_payments")
    .select("*")
    .eq("lead_id", session.lead_id)
    .is("deleted_at", null)
    .order("payment_date", { ascending: false })
    .returns<VehiclePayment[]>();

  const list = payments ?? [];
  const confirmed = list.filter((p) => p.is_confirmed);
  const totalUsd = confirmed.reduce((a, p) => a + (p.amount_usd ?? 0), 0);

  if (list.length === 0) {
    return (
      <div
        className="space-y-4"
        style={{ animation: "fade-up 0.4s ease both" }}
      >
        <h1 className="text-2xl font-bold text-(--color-ink)">Mis pagos</h1>
        <EmptyState
          icon={<CreditCard size={32} />}
          title="Sin pagos registrados"
          description="Los pagos de tu importación aparecerán aquí."
        />
      </div>
    );
  }

  return (
    <div
      className="space-y-6"
      style={{ animation: "fade-up 0.4s ease both" }}
    >
      {/* Header + summary */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-2xl font-bold text-(--color-ink)">Mis pagos</h1>
        <div className="rounded-2xl border border-(--color-line) bg-(--color-surface) px-5 py-3 text-right">
          <p className="text-xs text-(--color-ink-faint)">Total confirmado</p>
          <p className="tabular text-xl font-bold text-brand-500">
            {fmtUsd(totalUsd)}
          </p>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-line) text-left">
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint)">
                  Concepto
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint)">
                  Fecha
                </th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint)">
                  USD
                </th>
                <th className="hidden px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint) sm:table-cell">
                  BOB
                </th>
                <th className="hidden px-5 py-3 text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint) md:table-cell">
                  Método
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-(--color-ink-faint)">
                  Estado
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr
                  key={p.id}
                  className="border-b border-(--color-line) last:border-0 hover:bg-(--color-surface-2) transition-colors"
                >
                  <td className="px-5 py-4 font-medium text-(--color-ink)">
                    {p.concept}
                  </td>
                  <td className="px-5 py-4 text-(--color-ink-soft)">
                    {fmtDate(p.payment_date)}
                  </td>
                  <td className="tabular px-5 py-4 text-right font-semibold text-(--color-ink)">
                    {p.amount_usd != null ? fmtUsd(p.amount_usd) : "—"}
                  </td>
                  <td className="tabular hidden px-5 py-4 text-right text-(--color-ink-soft) sm:table-cell">
                    {p.amount_bob != null ? fmtBob(p.amount_bob) : "—"}
                  </td>
                  <td className="hidden px-5 py-4 text-(--color-ink-soft) md:table-cell">
                    {paymentMethodLabel[p.payment_method]}
                  </td>
                  <td className="px-5 py-4">
                    {p.is_confirmed ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-success-50 px-2.5 py-1 text-xs font-semibold text-success-600">
                        <CheckCircle2 size={11} />
                        Confirmado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-1 text-xs font-semibold text-(--color-ink-faint)">
                        <Clock size={11} />
                        Pendiente
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
