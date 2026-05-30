import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Car,
  CreditCard,
  FileText,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { getClientSession } from "@/lib/client-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { fmtUsd } from "@/lib/utils";

export const dynamic = "force-dynamic";

type LeadRow = {
  full_name: string;
  portal_password_expires_at: string | null;
};

export default async function ClienteHomePage() {
  const session = await getClientSession();
  if (!session) redirect("/auth/login?reason=expired");

  const supabase = createAdminClient();
  const leadId = session.lead_id;

  const [
    { data: lead },
    { data: vehicles },
    { data: payments },
    { data: quotes },
  ] = await Promise.all([
    supabase
      .from("leads")
      .select("full_name, portal_password_expires_at")
      .eq("id", leadId)
      .maybeSingle<LeadRow>(),
    supabase
      .from("vehicle_leads")
      .select("vehicle_id, vehicles(id, name, lot)")
      .eq("lead_id", leadId)
      .eq("is_active", true),
    supabase
      .from("vehicle_payments")
      .select("amount_usd")
      .eq("lead_id", leadId)
      .eq("is_confirmed", true),
    supabase.from("quotes").select("id").eq("lead_id", leadId),
  ]);

  await supabase.from("audit_logs").insert({
    action: "lead_viewed_profile",
    target_table: "leads",
    target_id: leadId,
    actor_lead_id: leadId,
    actor_id: null,
  });

  let daysLeft: number | null = null;
  if (lead?.portal_password_expires_at) {
    const diff =
      new Date(lead.portal_password_expires_at).getTime() - Date.now();
    daysLeft = Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  const totalPagos = (payments ?? []).reduce(
    (acc, p) => acc + (p.amount_usd ?? 0),
    0,
  );

  const stats = [
    {
      href: "/cliente/vehiculos",
      label: "Vehículos",
      value: (vehicles ?? []).length,
      Icon: Car,
      iconBg: "bg-brand-50 text-brand-500 dark:bg-brand-900/30",
    },
    {
      href: "/cliente/pagos",
      label: "Pagos confirmados",
      value: fmtUsd(totalPagos),
      tabular: true,
      Icon: CreditCard,
      iconBg: "bg-success-50 text-success-500",
    },
    {
      href: "/cliente/cotizaciones",
      label: "Cotizaciones",
      value: (quotes ?? []).length,
      Icon: FileText,
      iconBg: "bg-blue-50 text-blue-600",
    },
  ];

  return (
    <div className="space-y-6" style={{ animation: "fade-up 0.4s ease both" }}>
      {/* Greeting */}
      <div>
        <h1 className="text-2xl font-bold text-(--color-ink)">
          Hola, {lead?.full_name ?? "cliente"} 👋
        </h1>
        <p className="mt-1 text-sm text-(--color-ink-soft)">
          Este es tu portal de seguimiento de importación.
        </p>
      </div>

      {/* Password expiry alert */}
      {daysLeft !== null && (
        <div
          className={`flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm ${
            daysLeft <= 3
              ? "border-error-500/30 bg-error-50 text-error-600"
              : "border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-800 dark:bg-brand-900/20 dark:text-brand-300"
          }`}
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            {daysLeft <= 0
              ? "Tu contraseña de acceso ha expirado. Solicita una nueva a tu asesor."
              : `Tu contraseña vence en ${daysLeft} día${daysLeft !== 1 ? "s" : ""}. Solicita una nueva a tu asesor si necesitas más tiempo.`}
          </p>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(({ href, label, value, tabular, Icon, iconBg }) => (
          <Link
            key={href}
            href={href}
            className="group rounded-2xl border border-(--color-line) bg-(--color-surface) p-6 transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconBg}`}
              >
                <Icon className="h-5 w-5" />
              </div>
              <ArrowRight className="h-4 w-4 text-(--color-ink-faint) transition group-hover:translate-x-0.5 group-hover:text-brand-500" />
            </div>
            <p
              className={`mt-4 text-3xl font-bold text-(--color-ink) ${tabular ? "tabular" : ""}`}
            >
              {value}
            </p>
            <p className="mt-1 text-sm text-(--color-ink-soft)">{label}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
