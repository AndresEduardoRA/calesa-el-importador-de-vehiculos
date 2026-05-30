import { redirect } from "next/navigation";
import Link from "next/link";
import { getClientSession } from "@/lib/client-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmptyState } from "@/components/ui";
import { fmtUsd } from "@/lib/utils";
import { fmtDate } from "@/lib/dates";
import { FileText, ExternalLink, Calendar } from "lucide-react";
import type { Quote } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ClienteCotizacionesPage() {
  const session = await getClientSession();
  if (!session) redirect("/auth/login?reason=expired");

  const supabase = createAdminClient();

  const { data: quotes } = await supabase
    .from("quotes")
    .select("id, computed_total_usd, computed_total_bob, created_at")
    .eq("lead_id", session.lead_id)
    .order("created_at", { ascending: false })
    .returns<
      Pick<
        Quote,
        "id" | "computed_total_usd" | "computed_total_bob" | "created_at"
      >[]
    >();

  const list = quotes ?? [];

  if (list.length === 0) {
    return (
      <div
        className="space-y-4"
        style={{ animation: "fade-up 0.4s ease both" }}
      >
        <h1 className="text-2xl font-bold text-(--color-ink)">
          Mis cotizaciones
        </h1>
        <EmptyState
          icon={<FileText size={32} />}
          title="Sin cotizaciones"
          description="Tu asesor generará cotizaciones de importación para ti."
        />
      </div>
    );
  }

  return (
    <div
      className="space-y-6"
      style={{ animation: "fade-up 0.4s ease both" }}
    >
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-(--color-ink)">
          Mis cotizaciones
        </h1>
        <span className="rounded-full border border-(--color-line) bg-(--color-surface) px-3 py-1 text-xs font-medium text-(--color-ink-faint)">
          {list.length} {list.length === 1 ? "cotización" : "cotizaciones"}
        </span>
      </div>

      <div className="space-y-3">
        {list.map((q, i) => (
          <div
            key={q.id}
            className="flex items-center justify-between rounded-2xl border border-(--color-line) bg-(--color-surface) p-5 transition hover:border-(--color-line-strong) hover:shadow-sm"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <div className="flex items-center gap-4">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 text-xs text-(--color-ink-faint)">
                  <Calendar className="h-3 w-3" />
                  {fmtDate(q.created_at)}
                </div>
                {q.computed_total_usd != null && (
                  <p className="tabular mt-0.5 text-lg font-bold text-brand-500">
                    {fmtUsd(q.computed_total_usd)}
                  </p>
                )}
              </div>
            </div>
            {/* <Link
              href={`/cliente/cotizaciones/${q.id}`}
              className="btn btn-ghost btn-sm rounded-xl"
              aria-label="Ver cotización"
            >
              <ExternalLink size={14} />
              Ver
            </Link> */}
          </div>
        ))}
      </div>
    </div>
  );
}
