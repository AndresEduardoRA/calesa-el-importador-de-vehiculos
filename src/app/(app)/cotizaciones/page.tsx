import Link from "next/link";
import { Plus, FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { QuoteListItem } from "@/components/quote-list-item";
import type { QuoteWithLinks } from "@/components/quote-list-item";

export const dynamic = "force-dynamic";

const SELECT = [
  "id, created_at, created_by",
  "auction, fob_or_msrp, crane, transport, commission, documentation",
  "blue_dollar, official_dollar",
  "computed_fees, computed_transfer_usa, computed_cif",
  "computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total",
  "computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue",
  "hybrid_export_cost",
  "vehicle:vehicles(id, name, lot, year, image_url)",
  "lead:leads_safe(id, full_name)",
  "creator:profiles(handle, full_name)",
].join(", ");

const PAGE_SIZE = 20;
const SEARCH_CAP = 500;

export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  const sp = await searchParams;
  const { q, page: pageParam } = sp;
  const lq = q?.toLowerCase().trim() ?? "";

  const profile = await requireProfile();
  const supabase = await createClient();

  const isPrivileged = profile.role === "admin" || profile.role === "owner";

  let quotes: QuoteWithLinks[] | null;
  let total = 0;
  let page = 1;

  if (lq) {
    // Free-text search spans joined fields (vehicle.name, lead.full_name) so we
    // fetch a capped batch and filter client-side. Pagination is disabled.
    let query = supabase
      .from("quotes")
      .select(SELECT)
      .order("created_at", { ascending: false })
      .limit(SEARCH_CAP);

    if (!isPrivileged) query = query.eq("created_by", profile.id);

    const { data } = await query;
    const raw = data as QuoteWithLinks[] | null;
    quotes = raw?.filter((qt) => {
      const vehicle = qt.vehicle?.name?.toLowerCase() ?? "";
      const lead = qt.lead?.full_name?.toLowerCase() ?? "";
      return vehicle.includes(lq) || lead.includes(lq);
    }) ?? null;
    total = quotes?.length ?? 0;
  } else {
    // No search — full server-side pagination.
    page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = supabase
      .from("quotes")
      .select(SELECT, { count: "exact" })
      .order("created_at", { ascending: false });

    if (!isPrivileged) query = query.eq("created_by", profile.id);

    const { data, count } = await query.range(from, to);
    quotes = data as QuoteWithLinks[] | null;
    total = count ?? 0;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Historial"
        title="Cotizaciones"
        subtitle={
          isPrivileged
            ? "Todas las cotizaciones del sistema."
            : "Tus cotizaciones de importación."
        }
        action={
          <Link href="/cotizaciones/nuevo" className="btn btn-copper btn-sm">
            <Plus size={15} /> Nueva cotización
          </Link>
        }
      />

      <FilterBar placeholder="Buscar por vehículo o cliente…" />

      {lq && total >= SEARCH_CAP && (
        <p className="text-xs text-[var(--color-ink-faint)]">
          Mostrando hasta {SEARCH_CAP} resultados. Usa términos más específicos para acotar.
        </p>
      )}

      {quotes && quotes.length > 0 ? (
        <>
          <div className="grid gap-3">
            {quotes.map((qt) => (
              <QuoteListItem key={qt.id} quote={qt} />
            ))}
          </div>
          {!lq && (
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              searchParams={sp}
              basePath="/cotizaciones"
            />
          )}
        </>
      ) : (
        <EmptyState
          icon={<FileText size={32} />}
          title="Sin cotizaciones"
          description={
            lq
              ? "No hay cotizaciones que coincidan con la búsqueda."
              : "Crea tu primera cotización usando el botón de arriba."
          }
          action={
            !lq ? (
              <Link
                href="/cotizaciones/nuevo"
                className="btn btn-copper btn-sm"
              >
                <Plus size={15} /> Nueva cotización
              </Link>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
