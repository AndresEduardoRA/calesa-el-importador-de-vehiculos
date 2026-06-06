import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, Card } from "@/components/ui";
import { QuoteWizard } from "@/components/quote-wizard/quote-wizard";
import type { AppSettings, LeadSafe, Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function NuevoFlujoPage() {
  await requireProfile();
  const supabase = await createClient();

  const [{ data: settings }, { data: vehicles }, { data: leads }] =
    await Promise.all([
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
    ]);

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Nuevo flujo"
        title="Cotizador paso a paso"
        subtitle="Calcula el costo de importación en 5 pasos. Todos los valores son editables antes de guardar."
      />
      {settings ? (
        <QuoteWizard
          settings={settings}
          vehicles={vehicles ?? []}
          leads={leads ?? []}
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
