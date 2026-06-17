import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { PageHeader, Card } from "@/components/ui";
import { SettingsForm, StatesManager } from "@/components/settings-parts";
import {
  updateSettings,
  updateQuoteConstants,
  createState,
  addTransition,
  removeTransition,
} from "./actions";
import type { AppSettings } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function ConfiguracionPage() {
  const profile = await requireRole("owner", "admin");
  const isOwner = profile.role === "owner";
  const supabase = await createClient();

  const [
    { data: settings },
    { data: vStates },
    { data: vTrans },
  ] = await Promise.all([
    supabase.from("app_settings").select("*").eq("id", 1).maybeSingle<AppSettings>(),
    supabase.from("vehicle_states").select("*").order("sort_order").returns<{ id: string; name: string; color: string, is_initial: boolean, allowed_roles: string[], is_final: boolean }[]>(),
    supabase.from("vehicle_state_transitions").select("*").returns<{ id: string; from_state_id: string; to_state_id: string }[]>(),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        kicker="Administración"
        title="Configuración"
        subtitle={
          isOwner
            ? "Constantes del cotizador y flujos de estados."
            : "Editar constantes del cotizador."
        }
      />

      <section className="space-y-4">
        <h2 className="kicker">Cotizador</h2>
        {settings ? (
          <SettingsForm
            settings={settings}
            action={isOwner ? updateSettings : updateQuoteConstants}
            showOwnerSettings={isOwner}
          />
        ) : (
          <Card className="p-6">
            <p className="text-sm text-(--color-ink-soft)">
              No existe la fila de configuración (app_settings id=1). Ejecuta el seed del schema.
            </p>
          </Card>
        )}
      </section>

      {isOwner && (
        <section className="space-y-4">
          <h2 className="kicker">Flujos de estado</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            <StatesManager
              label="Estados de vehículo"
              states={vStates ?? []}
              transitions={vTrans ?? []}
              onCreate={createState.bind(null)}
              onAddTransition={addTransition.bind(null, "vehicle")}
              onRemoveTransition={removeTransition.bind(null, "vehicle")}
            />
          </div>
        </section>
      )}
    </div>
  );
}
