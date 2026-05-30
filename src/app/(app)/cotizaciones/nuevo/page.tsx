import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Card } from "@/components/ui";
import { QuoteCalculator } from "@/components/quote-calculator";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function CotizadorPage() {
  await requireProfile();
  const supabase = await createClient();

  const [{ data: settings }, { data: vehicles }, { data: leads }] = await Promise.all([
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle<AppSettings>(),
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
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Herramienta"
        title="Cotizador de importación"
        subtitle="Calcula el costo total de importar un vehículo a Bolivia. Los resultados se actualizan en tiempo real."
      />
      {settings ? (
        <QuoteCalculator
          settings={settings}
          vehicles={vehicles ?? []}
          leads={leads ?? []}
        />
      ) : (
        <Card className="p-6">
          <p className="text-sm text-(--color-ink-soft)">
            No se encontró la configuración de costos. Pide al dueño que la inicialice en
            Configuración.
          </p>
        </Card>
      )}
    </div>
  );
}
