import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Card } from "@/components/ui";
import { NewQuoteSwitcher } from "@/components/new-quote-switcher";
import type { ChinaPrefill } from "@/components/china-quote-wizard";
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
  LeadSafe,
  Vehicle,
} from "@/types/database";
import type { VehicleType, WizardPrefill } from "@/components/quote-wizard/types";

export const dynamic = "force-dynamic";

function num(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const n = Number(v);
  return isNaN(n) ? undefined : n;
}

export default async function NuevoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const profile = await requireProfile();
  const sp = await searchParams;
  const supabase = await createClient();

  const [
    { data: settings },
    { data: vehicles },
    { data: leads },
    { data: categories },
    { data: catalogVehicles },
  ] = await Promise.all([
    supabase
      .from("app_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle<AppSettings>(),
    supabase
      .from("vehicles")
      .select("id, name, lot")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<Pick<Vehicle, "id" | "name" | "lot">[]>(),
    supabase
      .from("leads_safe")
      .select("id, full_name")
      .order("full_name")
      .returns<Pick<LeadSafe, "id" | "full_name">[]>(),
    supabase
      .from("catalog_categories")
      .select("*")
      .order("sort_order")
      .order("name")
      .returns<CatalogCategory[]>(),
    supabase
      .from("catalog_vehicles")
      .select("*")
      .order("sort_order")
      .returns<CatalogVehicle[]>(),
  ]);

  const VALID_VEHICLE_TYPES: VehicleType[] = ["auto", "moto", "hybrid", "usa_chile"];

  const hasPrefill = !!(sp.auction || sp.lead_id || sp.vehicle_id || sp.vehicle_name);
  const prefill: WizardPrefill | undefined = hasPrefill
    ? {
        state: {
          auction: num(sp.auction) ?? 0,
          fob_or_msrp: num(sp.fob_or_msrp) ?? 0,
          crane: num(sp.crane) ?? 0,
          transport: num(sp.transport) ?? 0,
          commission: num(sp.commission),
          documentation: num(sp.documentation),
          hybrid_export_cost: num(sp.hybrid_export_cost) ?? 0,
          blue_dollar: num(sp.blue_dollar),
          official_dollar: num(sp.official_dollar),
          fees_percent: num(sp.fees_percent),
          transfer_percent: num(sp.transfer_percent),
          ...(sp.vehicle_type && VALID_VEHICLE_TYPES.includes(sp.vehicle_type as VehicleType)
            ? { vehicleType: sp.vehicle_type as VehicleType }
            : {}),
          gasoline_dp_factor: num(sp.gasoline_dp_factor),
          flete: num(sp.flete),
          sure_percent: num(sp.sure_percent),
          gto_pto: num(sp.gto_pto),
          gto_garage: num(sp.gto_garage),
          utility: num(sp.utility),
          ga_percent: num(sp.ga_percent),
          iva_percent: num(sp.iva_percent),
          ice_percent: num(sp.ice_percent),
          policy_garage_invoice: num(sp.policy_garage_invoice),
          policy_agencia: num(sp.policy_agencia),
          policy_gas_and_sao: num(sp.policy_gas_and_sao),
          policy_sales_invoice: num(sp.policy_sales_invoice),
          policy_storage: num(sp.policy_storage),
          ...(sp.vehicle_id && sp.vehicle_name && sp.vehicle_lot
            ? {
                linkedVehicle: {
                  id: sp.vehicle_id,
                  name: sp.vehicle_name,
                  lot: sp.vehicle_lot,
                  image_url: sp.vehicle_image ?? null,
                },
                lotOrUrl: sp.vehicle_lot,
              }
            : {}),
          ...(sp.title
            ? { title: sp.title }
            : sp.vehicle_name
              ? { title: sp.vehicle_name }
              : {}),
          ...(sp.lead_id ? { leadId: sp.lead_id } : {}),
        },
        lead: sp.lead_id && sp.lead_name
          ? { id: sp.lead_id, name: sp.lead_name }
          : undefined,
      }
    : undefined;

  const initialSource = sp.source === "china" ? "china" : "usa";

  const chinaPrefill: ChinaPrefill | undefined =
    sp.source === "china"
      ? {
          catalog_vehicle_id: sp.catalog_vehicle_id ?? null,
          title: sp.title ?? sp.vehicle_name ?? undefined,
          purchase_china: num(sp.purchase_china ?? sp.fob_or_msrp),
          transport: num(sp.transport),
          blue_dollar: num(sp.blue_dollar),
          official_dollar: num(sp.official_dollar),
          lead:
            sp.lead_id && sp.lead_name
              ? { id: sp.lead_id, name: sp.lead_name }
              : null,
        }
      : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        // kicker="Nueva cotización"
        title="Cotizador de importación"
        // subtitle="Calcula el costo total de importar un vehículo. Todos los valores son editables antes de guardar."
      />
      {settings ? (
        <NewQuoteSwitcher
          settings={settings}
          vehicles={vehicles ?? []}
          leads={leads ?? []}
          asesor={profile.full_name || profile.handle || "—"}
          usaPrefill={prefill}
          categories={categories ?? []}
          catalogVehicles={catalogVehicles ?? []}
          chinaPrefill={chinaPrefill}
          canManageCatalog={profile.role === "admin" || profile.role === "owner"}
          initialSource={initialSource}
        />
      ) : (
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            No se encontró la configuración de costos. Pide al dueño que la
            inicialice en Configuración.
          </p>
        </Card>
      )}
    </div>
  );
}
