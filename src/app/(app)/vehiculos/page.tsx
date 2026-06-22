import Link from "next/link";
import { Car, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui";
import { FilterBar } from "@/components/filter-bar";
import { PaginationBar } from "@/components/pagination";
import { normalizeSearch } from "@/lib/utils";
import type { Vehicle } from "@/types/database";
import type { VehicleQuoteSummary } from "@/components/vehicle-quote-button";
import {
  VehiclesListClient,
  type VehicleFollowUpPreview,
} from "./vehicles-list";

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

  // Reservation summary, quotes, and vehicle follow-ups for drawer previews.
  const vehicleIds = list.map((v) => v.id);
  const resSummary = new Map<string, { pending: number; has_confirmed: boolean }>();
  const quotesByVehicle = new Map<string, VehicleQuoteSummary[]>();
  const vFollowUpsByVehicle = new Map<string, VehicleFollowUpPreview[]>();

  if (vehicleIds.length > 0) {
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

    const [resResult, quoteResult, fuResult] = await Promise.all([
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
      supabase
        .from("vehicle_follow_ups")
        .select("id, vehicle_id, type, summary, happened_at")
        .in("vehicle_id", vehicleIds)
        .is("deleted_at", null)
        .order("happened_at", { ascending: false })
        .returns<VehicleFollowUpPreview[]>(),
    ]);

    for (const r of resResult.data ?? []) {
      const s = resSummary.get(r.vehicle_id) ?? { pending: 0, has_confirmed: false };
      if (r.status === "pending") s.pending++;
      if (r.status === "confirmed") s.has_confirmed = true;
      resSummary.set(r.vehicle_id, s);
    }

    for (const q of (quoteResult.data as unknown as QuoteRow[]) ?? []) {
      const arr = quotesByVehicle.get(q.vehicle_id) ?? [];
      if (arr.length < 3) {
        const vehicle = list.find((v) => v.id === q.vehicle_id);
        arr.push({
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
        quotesByVehicle.set(q.vehicle_id, arr);
      }
    }

    for (const fu of fuResult.data ?? []) {
      const arr = vFollowUpsByVehicle.get(fu.vehicle_id) ?? [];
      if (arr.length < 3) {
        arr.push(fu);
        vFollowUpsByVehicle.set(fu.vehicle_id, arr);
      }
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
          <VehiclesListClient
            list={list}
            stateMap={stateMap}
            resSummary={resSummary}
            quotesByVehicle={quotesByVehicle}
            vFollowUpsByVehicle={vFollowUpsByVehicle}
          />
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
