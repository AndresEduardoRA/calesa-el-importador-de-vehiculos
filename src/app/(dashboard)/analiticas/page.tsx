import { TrendingUp, Users, Car, Wallet, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card, Stat, EmptyState } from "@/components/ui/ui";
import { fmtUsd, fmtBob, fmtNum, contrastText } from "@/lib/utils";
import type { Analytics } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function AnaliticasPage() {
  await requireRole("owner");
  const supabase = await createClient();

  const to = new Date();
  const from = new Date();
  from.setDate(from.getDate() - 30);

  const { data, error } = await supabase.rpc("get_analytics", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
  });

  const a = data as Analytics | null;

  if (error || !a) {
    return (
      <div className="space-y-6">
        <PageHeader kicker="Administración" title="Analíticas" />
        <EmptyState
          icon={<TrendingUp size={32} />}
          title="Sin datos"
          description={
            error?.message ?? "No se pudieron calcular las métricas todavía."
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Administración"
        title="Analíticas"
        subtitle="Resumen de los últimos 30 días."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Leads totales"
          value={fmtNum(a.leads.total)}
          hint={`${a.leads.new} nuevos`}
          accent
        />
        <Stat
          label="Oportunidades"
          value={fmtNum(a.opportunities.total)}
          hint={`${a.opportunities.open} abiertas · ${a.opportunities.won} ganadas`}
        />
        <Stat
          label="Vehículos"
          value={fmtNum(a.vehicles.total)}
          hint={`${a.vehicles.with_lead} con cliente`}
        />
        <Stat
          label="Pagos confirmados"
          value={fmtUsd(a.payments.total_usd)}
          hint={`${a.payments.confirmed} de ${a.payments.count}`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Target size={16} className="text-(--color-copper)" /> Oportunidades
            por etapa
          </h2>
          <DistBars
            items={a.opportunities_by_state}
            total={a.opportunities.total}
          />
        </Card>

        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Car size={16} className="text-[var(--color-copper)]" /> Vehículos
            por estado
          </h2>
          <DistBars items={a.vehicles_by_state} total={a.vehicles.total} />
        </Card>
      </div>

      <Card className="p-5">
        <p className="kicker mb-3">Oportunidades del periodo</p>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <p className="tabular text-2xl font-semibold">
              {fmtNum(a.opportunities.new)}
            </p>
            <p className="mt-0.5 text-(--color-ink-soft)">nuevas</p>
          </div>
          <div>
            <p className="tabular text-2xl font-semibold text-pine">
              {fmtNum(a.opportunities.won)}
            </p>
            <p className="mt-0.5 text-(--color-ink-soft)">ganadas</p>
          </div>
          <div>
            <p className="tabular text-2xl font-semibold text-(--color-rust)">
              {fmtNum(a.opportunities.lost)}
            </p>
            <p className="mt-0.5 text-(--color-ink-soft)">perdidas</p>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-5">
          <p className="kicker mb-3">Seguimientos</p>
          <p className="tabular text-2xl font-semibold">
            {fmtNum(a.follow_ups.period)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
            en el periodo · {a.follow_ups.pending_reminders} recordatorios
            pendientes
          </p>
        </Card>
        <Card className="p-5">
          <p className="kicker mb-3">Cotizaciones</p>
          <p className="tabular text-2xl font-semibold">
            {fmtNum(a.quotes.period)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
            {fmtNum(a.quotes.total)} en total
          </p>
        </Card>
        <Card className="p-5">
          <p className="kicker mb-3">Pagos (Bs)</p>
          <p className="tabular text-2xl font-semibold">
            {fmtBob(a.payments.total_bob)}
          </p>
          <p className="mt-1 text-sm text-[var(--color-ink-soft)]">
            {a.payments.pending} pendientes
          </p>
        </Card>
      </div>

      {a.advisors && a.advisors.length > 0 && (
        <Card className="p-5">
          <h2 className="mb-4 flex items-center gap-2 font-semibold">
            <Wallet size={16} className="text-[var(--color-copper)]" />{" "}
            Desempeño por asesor
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-line)] text-left text-xs text-[var(--color-ink-faint)]">
                  <th className="py-2 pr-3 font-medium">Asesor</th>
                  <th className="py-2 pr-3 text-right font-medium">Leads</th>
                  <th className="py-2 pr-3 text-right font-medium">
                    Seguimientos
                  </th>
                  <th className="py-2 text-right font-medium">Pagos</th>
                </tr>
              </thead>
              <tbody>
                {a.advisors.map((adv) => (
                  <tr
                    key={adv.id}
                    className="border-b border-[var(--color-line)]/60"
                  >
                    <td className="py-2 pr-3">{adv.name}</td>
                    <td className="tabular py-2 pr-3 text-right">
                      {fmtNum(adv.leads_total)}
                    </td>
                    <td className="tabular py-2 pr-3 text-right">
                      {fmtNum(adv.follow_ups_period)}
                    </td>
                    <td className="tabular py-2 text-right">
                      {fmtNum(adv.payments_period)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function DistBars({
  items,
  total,
}: {
  items:
    | { state_id: string; state_name: string; color: string; count: number }[]
    | null;
  total: number;
}) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-[var(--color-ink-faint)]">Sin datos.</p>;
  }
  const max = Math.max(...items.map((i) => i.count), 1);
  return (
    <ul className="space-y-2.5">
      {items.map((i) => (
        <li key={i.state_id}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span
              className="badge border-transparent"
              style={{ background: i.color, color: contrastText(i.color) }}
            >
              {i.state_name}
            </span>
            <span className="tabular text-[var(--color-ink-soft)]">
              {i.count}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
            <div
              className="h-full rounded-full"
              style={{
                width: `${(i.count / max) * 100}%`,
                background: i.color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
