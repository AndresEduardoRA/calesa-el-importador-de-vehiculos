import Link from "next/link";
import { Car, Plus, Gavel, Clock } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, StatePill, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { fmtUsd, fmtDateTime, normalizeSearch } from "@/lib/utils";
import type { Vehicle } from "@/types/database";
import { VehicleQuoteButton, type VehicleQuoteSummary } from "@/components/vehicle-quote-button";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

export default async function VehiclesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    estado?: string;
    subasta?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const supabase = await createClient();

  const { data: states } = await supabase
    .from("vehicle_states")
    .select("*")
    .order("sort_order");
  const stateMap = new Map(
    (
      states as
        | {
            id: string;
            name: string;
            color: string;
            is_initial: boolean;
            allowed_roles: string[];
          }[]
        | null
    )?.map((s) => [s.id, s]) ?? [],
  );

  let query = supabase
    .from("vehicles")
    .select("*", { count: "exact" })
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (sp.q) {
    const nq = normalizeSearch(sp.q);
    query = query.or(`name.ilike.%${nq}%,lot.ilike.%${nq}%`);
  }
  if (sp.estado) query = query.eq("current_state_id", sp.estado);
  if (sp.subasta === "activa")
    query = query
      .not("auction_end_at", "is", null)
      .gt("auction_end_at", new Date().toISOString());

  const { data: vehicles, count } = await query.range(from, to);
  const list = (vehicles as Vehicle[] | null) ?? [];
  const total = count ?? 0;

  // Reservation summary for badges (RLS-filtered: admins see all, advisors see own).
  const vehicleIds = list.map((v) => v.id);
  const resSummary = new Map<
    string,
    { pending: number; has_confirmed: boolean }
  >();
  const quoteMap = new Map<string, VehicleQuoteSummary>();

  if (vehicleIds.length > 0) {
    const [resResult, quoteResult] = await Promise.all([
      supabase
        .from("vehicle_reservations")
        .select("vehicle_id, status")
        .in("vehicle_id", vehicleIds)
        .in("status", ["pending", "confirmed"]),
      supabase
        .from("quotes")
        .select(
          "id, vehicle_id, created_at, computed_total_usd, kind, status, creator:profiles!quotes_created_by_fkey(full_name, handle), lead:leads_safe(full_name)",
        )
        .in("vehicle_id", vehicleIds)
        .order("created_at", { ascending: false }),
    ]);

    for (const r of resResult.data ?? []) {
      const s = resSummary.get(r.vehicle_id) ?? {
        pending: 0,
        has_confirmed: false,
      };
      if (r.status === "pending") s.pending++;
      if (r.status === "confirmed") s.has_confirmed = true;
      resSummary.set(r.vehicle_id, s);
    }

    type QuoteRow = {
      id: string;
      vehicle_id: string;
      created_at: string;
      computed_total_usd: number | null;
      kind: string;
      status: string;
      creator: { full_name: string; handle: string | null } | null;
      lead: { full_name: string } | null;
    };
    // Keep only the latest quote per vehicle
    for (const q of (quoteResult.data as unknown as QuoteRow[]) ?? []) {
      if (quoteMap.has(q.vehicle_id)) continue;
      const vehicle = list.find((v) => v.id === q.vehicle_id);
      quoteMap.set(q.vehicle_id, {
        id: q.id,
        vehicleId: q.vehicle_id,
        vehicleName: vehicle?.name ?? "",
        vehicleLot: vehicle?.lot ?? "",
        createdAt: q.created_at,
        computedTotalUsd: q.computed_total_usd,
        kind: q.kind,
        status: q.status,
        creatorName: q.creator?.full_name ?? q.creator?.handle ?? null,
        leadName: q.lead?.full_name ?? null,
      });
    }
  }

  return (
    <>
      <PageHeader
        kicker="Inventario"
        title="Vehículos"
        subtitle="Inventario de unidades importadas y en proceso."
        action={
          <Link href="/vehiculos/nuevo" className="btn btn-copper">
            <Plus size={16} /> Nuevo vehículo
          </Link>
        }
      />

      <FilterBar
        states={(
          states as
            | {
                id: string;
                name: string;
                color: string;
                is_initial: boolean;
                allowed_roles: string[];
              }[]
            | null
        )?.map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          is_initial: s.is_initial,
          allowed_roles: s.allowed_roles,
        }))}
        placeholder="Buscar por nombre, lote…"
      />

      {list.length === 0 ? (
        <EmptyState
          icon={<Car size={32} />}
          title="No hay vehículos"
          description="Ajusta los filtros o registra un nuevo vehículo."
          action={
            <Link href="/vehiculos/nuevo" className="btn btn-primary">
              <Plus size={16} /> Registrar vehículo
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((v) => {
              const st = v.current_state_id
                ? stateMap.get(v.current_state_id)
                : null;
              const auctionLive =
                v.auction_end_at && new Date(v.auction_end_at) > new Date();
              const res = resSummary.get(v.id);
              return (
                <Link key={v.id} href={`/vehiculos/${v.id}`} className="group">
                  <div className="card overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md">
                    <div className="relative aspect-[16/10] bg-(--color-surface-2)">
                      {v.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={v.image_url}
                          alt={v.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                          <Car size={36} />
                        </div>
                      )}
                      {auctionLive && (
                        <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-(--color-rust) px-2 py-0.5 text-[0.65rem] font-semibold text-white">
                          <Gavel size={11} /> En subasta
                        </span>
                      )}
                      <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
                        Lote {v.lot}
                      </span>
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-semibold leading-tight">
                          {v.name}
                        </h3>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {res?.has_confirmed && (
                            <span className="badge badge-pine text-[0.65rem]">
                              reservado
                            </span>
                          )}
                          {!res?.has_confirmed && res && res.pending > 0 && (
                            <span className="badge text-[0.65rem]">
                              {res.pending} reserva{res.pending > 1 ? "s" : ""}{" "}
                              pend.
                            </span>
                          )}
                          <StatePill
                            name={st?.name ?? null}
                            color={st?.color}
                          />
                        </div>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-(--color-ink-faint)">
                        <span>{v.year ?? "—"}</span>
                        {v.color && <span>· {v.color}</span>}
                      </div>
                      <div className="mt-3 flex items-end justify-between">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                            Precio aprox.
                          </span>

                          <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                            {fmtUsd(v.price)}
                          </span>
                        </div>

                        {auctionLive && (
                          <span className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-1 text-[0.65rem] font-medium text-(--color-rust)">
                            <Clock size={11} />
                            {fmtDateTime(v.auction_end_at)}
                          </span>
                        )}
                      </div>

                      {quoteMap.has(v.id) && (
                        <VehicleQuoteButton quote={quoteMap.get(v.id)!} />
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            total={total}
            searchParams={sp}
            basePath="/vehiculos"
          />
        </>
      )}
    </>
  );
}
