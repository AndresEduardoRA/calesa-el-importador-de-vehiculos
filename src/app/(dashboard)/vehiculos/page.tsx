import Link from "next/link";
import { Car, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, EmptyState } from "@/components/ui/ui";
import { FilterBar } from "@/components/ui/filter-bar";
import { PaginationBar } from "@/components/ui/pagination";
import { normalizeSearch } from "@/lib/utils";
import type { Vehicle } from "@/types/database";
import type { QuoteWithLinks } from "@/features/cotizaciones/components/quote-list-item";
import {
  VehiclesListClient,
  type VehicleFollowUpPreview,
} from "../../../features/vehiculos/components/vehicles-list";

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

  // Current advisor profile for social arts
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const advisor = user
    ? await supabase
        .from("profiles")
        .select("full_name, phone")
        .eq("id", user.id)
        .maybeSingle()
        .then(({ data }) => ({
          name: data?.full_name ?? null,
          phone: data?.phone ?? null,
        }))
    : null;

  const { data: settingsRow } = await supabase
    .from("app_settings")
    .select("quote_exchange_mode")
    .eq("id", 1)
    .maybeSingle();
  const exchangeMode = (settingsRow?.quote_exchange_mode ?? "both") as
    | "official"
    | "blue"
    | "both";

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

  if (sp.subasta === "activa") {
    query = query
      .not("auction_end_at", "is", null)
      .gt("auction_end_at", new Date().toISOString());
  } else if (sp.subasta === "proxima") {
    query = (query as typeof query)
      .in("sale_status", ["FUTURE", "PRE_BID"])
      .order("auction_date", { ascending: true });
  }

  const { data: vehicles, count } = await query.range(from, to);
  const list = (vehicles as Vehicle[] | null) ?? [];
  const total = count ?? 0;

  // ── Creator profiles ───────────────────────────────────────────────────────
  type ProfileRow = { id: string; full_name: string; handle: string | null };
  const creatorIds = [...new Set(list.map((v) => v.created_by))];
  const creatorsByVehicle = new Map<string, string>();

  if (creatorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name, handle")
      .in("id", creatorIds)
      .returns<ProfileRow[]>();

    const profileMap = new Map(
      (profiles ?? []).map((p) => [
        p.id,
        p.full_name || p.handle || "—",
      ]),
    );
    for (const v of list) {
      const name = profileMap.get(v.created_by);
      if (name) creatorsByVehicle.set(v.id, name);
    }
  }

  // ── Reservation summary, quotes, and vehicle follow-ups ────────────────────
  const vehicleIds = list.map((v) => v.id);
  const resSummary = new Map<string, { pending: number; has_confirmed: boolean }>();
  const quotesByVehicle = new Map<string, QuoteWithLinks[]>();
  const vFollowUpsByVehicle = new Map<string, VehicleFollowUpPreview[]>();

  if (vehicleIds.length > 0) {
    type QuoteRow = {
      id: string;
      vehicle_id: string | null;
      created_at: string;
      created_by: string;
      auction: number;
      fob_or_msrp: number;
      crane: number;
      transport: number;
      commission: number;
      documentation: number;
      hybrid_export_cost: number;
      special_usa_account_enabled: boolean | null;
      special_usa_account: number | null;
      blue_dollar: number;
      official_dollar: number;
      fees_percent: number;
      transfer_percent: number;
      computed_fees: number | null;
      computed_transfer_usa: number | null;
      computed_cif: number | null;
      computed_tax_ga: number | null;
      computed_tax_iva: number | null;
      computed_tax_ice: number | null;
      computed_tax_total: number | null;
      computed_policy: number | null;
      computed_total_usd: number | null;
      computed_total_bob: number | null;
      computed_total_usd_blue: number | null;
      participation_guarantee: number | null;
      show_participation_guarantee?: boolean | null;
      exchange_mode: "official" | "blue" | "both" | null;
      show_bob: boolean;
      constants_snapshot: Record<string, unknown> | null;
      import_source: string;
      china_snapshot: Record<string, unknown> | null;
      catalog_vehicle_id: string | null;
      status: string;
      kind: string;
      reference_url: string | null;
      title: string | null;
      invoice_number: string | null;
      invoice_url: string | null;
      invoice_amount_usd: number | null;
      invoice_date: string | null;
      creator: { full_name: string; handle: string | null } | null;
      lead: { id: string | null; full_name: string | null } | null;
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
          [
            "id, vehicle_id, created_at, created_by",
            "auction, fob_or_msrp, crane, transport, commission, documentation, hybrid_export_cost",
            "special_usa_account_enabled, special_usa_account",
            "blue_dollar, official_dollar, fees_percent, transfer_percent",
            "computed_fees, computed_transfer_usa, computed_cif",
            "computed_tax_ga, computed_tax_iva, computed_tax_ice, computed_tax_total",
            "computed_policy, computed_total_usd, computed_total_bob, computed_total_usd_blue",
            "participation_guarantee, show_participation_guarantee, constants_snapshot, import_source, china_snapshot, catalog_vehicle_id",
            "status, kind, reference_url, title",
            "invoice_number, invoice_url, invoice_amount_usd, invoice_date",
            "exchange_mode, show_bob",
            "creator:profiles!quotes_created_by_fkey(full_name, handle)",
            "lead:leads_safe(id, full_name)",
          ].join(", "),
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
      if (!q.vehicle_id) continue;
      const vehicle = list.find((v) => v.id === q.vehicle_id);
      if (!vehicle) continue;
      const arr = quotesByVehicle.get(q.vehicle_id) ?? [];
      if (arr.length < 3) {
        const quoteWithLinks: QuoteWithLinks = {
          id: q.id,
          created_at: q.created_at,
          created_by: q.created_by,
          auction: q.auction,
          fob_or_msrp: q.fob_or_msrp,
          crane: q.crane,
          transport: q.transport,
          commission: q.commission,
          documentation: q.documentation,
          hybrid_export_cost: q.hybrid_export_cost,
          special_usa_account_enabled: q.special_usa_account_enabled,
          special_usa_account: q.special_usa_account,
          blue_dollar: q.blue_dollar,
          official_dollar: q.official_dollar,
          fees_percent: q.fees_percent,
          transfer_percent: q.transfer_percent,
          computed_fees: q.computed_fees,
          computed_transfer_usa: q.computed_transfer_usa,
          computed_cif: q.computed_cif,
          computed_tax_ga: q.computed_tax_ga,
          computed_tax_iva: q.computed_tax_iva,
          computed_tax_ice: q.computed_tax_ice,
          computed_tax_total: q.computed_tax_total,
          computed_policy: q.computed_policy,
          computed_total_usd: q.computed_total_usd,
          computed_total_bob: q.computed_total_bob,
          computed_total_usd_blue: q.computed_total_usd_blue,
          participation_guarantee: q.participation_guarantee,
          show_participation_guarantee: q.show_participation_guarantee,
          exchange_mode: q.exchange_mode,
          show_bob: q.show_bob,
          constants_snapshot: q.constants_snapshot,
          import_source: q.import_source,
          china_snapshot: q.china_snapshot,
          catalog_vehicle_id: q.catalog_vehicle_id,
          status: q.status,
          kind: q.kind,
          reference_url: q.reference_url,
          title: q.title,
          invoice_number: q.invoice_number,
          invoice_url: q.invoice_url,
          invoice_amount_usd: q.invoice_amount_usd,
          invoice_date: q.invoice_date,
          vehicle: {
            id: vehicle.id,
            name: vehicle.name,
            lot: vehicle.lot,
            year: vehicle.year,
            image_url: vehicle.image_url,
            image_url_2: vehicle.image_url_2,
            image_url_3: vehicle.image_url_3,
            image_url_4: vehicle.image_url_4,
            image_url_5: vehicle.image_url_5,
            source_url: vehicle.source_url,
            auction_date: vehicle.auction_date,
            auction_end_at: vehicle.auction_end_at,
            color: vehicle.color,
            mileage: vehicle.mileage,
            transmission: vehicle.transmission as string | null,
            engine_type: vehicle.engine_type,
            cylinders: vehicle.cylinders,
            drivetrain: vehicle.drivetrain,
            fuel_type: vehicle.fuel_type,
            primary_damage: vehicle.primary_damage,
            secondary_damage: vehicle.secondary_damage,
            has_key: vehicle.has_key,
            run_and_drive: vehicle.run_and_drive,
            title_code: vehicle.title_code,
          },
          lead:
            q.lead?.id && q.lead?.full_name
              ? { id: q.lead.id, full_name: q.lead.full_name }
              : null,
          creator: q.creator,
        };
        arr.push(quoteWithLinks);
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
        extraFilters={[
          {
            param: "subasta",
            label: "Subasta",
            options: [
              { value: "activa", label: "En subasta" },
              { value: "proxima", label: "Próxima subasta" },
            ],
          },
        ]}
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
            creatorsByVehicle={creatorsByVehicle}
            advisor={advisor ?? undefined}
            exchangeMode={exchangeMode}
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
