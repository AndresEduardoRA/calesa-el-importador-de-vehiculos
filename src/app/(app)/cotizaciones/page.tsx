import Link from "next/link";
import { Plus, FileText } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { QuoteAccordionItem } from "@/components/quote-accordion";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import { normalizeSearch } from "@/lib/utils";
import { reportQuote, hideQuote, invalidateQuote, deleteQuote } from "./actions";

export const dynamic = "force-dynamic";

// Use leads directly (same RLS as leads_safe) to avoid PostgREST view-cache
// ambiguity after the leads_safe view was recreated by the migration.
const SELECT = [
  "id, created_at, created_by",
  "auction, fob_or_msrp, crane, transport, commission, documentation",
  "blue_dollar, official_dollar, fees_percent, transfer_percent",
  "computed_fees, computed_transfer_usa, computed_cif",
  "computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total",
  "computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue",
  "hybrid_export_cost, constants_snapshot",
  "status, kind, reference_url, title",
  "invoice_number, invoice_url, invoice_amount_usd, invoice_date",
  "vehicle:vehicles(id, name, lot, year, image_url, source_url, auction_date, color, mileage, transmission, engine_type, cylinders, drivetrain, fuel_type, primary_damage, secondary_damage, has_key, run_and_drive, title_code)",
  "lead:leads_safe(id, full_name)",
  "creator:profiles!quotes_created_by_fkey(handle, full_name)",
].join(", ");

const PAGE_SIZE = 20;
const SEARCH_CAP = 500;

export default async function CotizacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; status?: string; owner?: string }>;
}) {
  const sp = await searchParams;
  const { q, page: pageParam, status: statusFilter, owner: ownerFilter } = sp;
  const lq = q ? normalizeSearch(q.trim()) : "";

  const profile = await requireProfile();
  const isAdminOrOwner = profile.role === "admin" || profile.role === "owner";
  const supabase = await createClient();

  let quotes: QuoteWithLinks[] | null = null;
  let total = 0;
  let page = 1;
  let queryError: string | null = null;

  if (lq) {
    // Free-text search spans joined fields (vehicle.name, lead.full_name) so we
    // fetch a capped batch and filter client-side. Pagination is disabled.
    let query = supabase
      .from("quotes")
      .select(SELECT)
      .order("created_at", { ascending: false })
      .limit(SEARCH_CAP);

    if (statusFilter) query = query.eq("status", statusFilter);
    if (ownerFilter === "mine") query = query.eq("created_by", profile.id);
    if (!isAdminOrOwner && !statusFilter)
      query = query.or(`status.neq.hidden,created_by.eq.${profile.id}`);

    const { data, error } = await query;
    if (error) {
      queryError = error.message;
    } else {
      const raw = data as unknown as QuoteWithLinks[] | null;
      quotes =
        raw?.filter((qt) => {
          const vehicle = normalizeSearch(qt.vehicle?.name ?? "");
          const lead = normalizeSearch(qt.lead?.full_name ?? "");
          return vehicle.includes(lq) || lead.includes(lq);
        }) ?? null;
      total = quotes?.length ?? 0;
    }
  } else {
    // No search — full server-side pagination.
    page = Math.max(1, parseInt(pageParam ?? "1", 10) || 1);
    const from = (page - 1) * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;

    let query = supabase
      .from("quotes")
      .select(SELECT, { count: "exact" })
      .order("created_at", { ascending: false });

    if (statusFilter) query = query.eq("status", statusFilter);
    if (ownerFilter === "mine") query = query.eq("created_by", profile.id);
    if (!isAdminOrOwner && !statusFilter)
      query = query.or(`status.neq.hidden,created_by.eq.${profile.id}`);

    const { data, count, error } = await query.range(from, to);
    if (error) {
      queryError = error.message;
    } else {
      quotes = data as unknown as QuoteWithLinks[] | null;
      total = count ?? 0;
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Historial"
        title="Cotizaciones"
        subtitle={"Todas las cotizaciones del sistema."}
        action={
          <Link href="/cotizaciones/nuevo" className="btn btn-copper btn-sm">
            <Plus size={15} /> Nueva cotización
          </Link>
        }
      />

      <FilterBar
        placeholder="Buscar por vehículo o cliente…"
        extraFilters={[
          {
            param: "owner",
            label: "Ver",
            options: [
              { value: "mine", label: "Mis cotizaciones" },
            ],
          },
          {
            param: "status",
            label: "Estado",
            options: [
              { value: "active", label: "Activas" },
              { value: "reported", label: "Reportadas" },
              { value: "hidden", label: "Ocultas" },
              { value: "invalid", label: "Inválidas" },
            ],
          },
        ]}
      />

      {queryError && (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          Error al cargar cotizaciones: {queryError}
        </p>
      )}

      {lq && total >= SEARCH_CAP && (
        <p className="text-xs text-(--color-ink-faint)">
          Mostrando hasta {SEARCH_CAP} resultados. Usa términos más específicos
          para acotar.
        </p>
      )}

      {quotes && quotes.length > 0 ? (
        <>
          <div className="grid gap-3">
            {quotes.map((qt) => (
              <QuoteAccordionItem
                key={qt.id}
                quote={qt}
                currentUserId={profile.id}
                currentUserRole={profile.role}
                onReport={reportQuote}
                onHide={hideQuote}
                onInvalidate={invalidateQuote}
                onDelete={deleteQuote}
              />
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
