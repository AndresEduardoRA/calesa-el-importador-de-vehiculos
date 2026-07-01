import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui";
import { SettingsForm, StatesManager, ContactCategoriesManager } from "@/components/settings-parts";
import {
  updateSettings,
  updateQuoteConstants,
  createState,
  addTransition,
  removeTransition,
} from "@/app/(app)/configuracion/actions";
import {
  createContactCategory,
  updateContactCategory,
  deleteContactCategory,
} from "@/app/(app)/contactos/actions";
import type { AppSettings, ContactCategory, Profile } from "@/types/database";

export async function ConfiguracionPanel({ profile }: { profile: Profile }) {
  const isOwner = profile.role === "owner";
  const supabase = await createClient();

  const [{ data: settings }, { data: vStates }, { data: vTrans }, { data: contactCategories }] =
    await Promise.all([
      supabase
        .from("app_settings")
        .select("*")
        .eq("id", 1)
        .maybeSingle<AppSettings>(),
      supabase
        .from("vehicle_states")
        .select("*")
        .order("sort_order")
        .returns<
          {
            id: string;
            name: string;
            color: string;
            is_initial: boolean;
            allowed_roles: string[];
            is_final: boolean;
          }[]
        >(),
      supabase
        .from("vehicle_state_transitions")
        .select("*")
        .returns<{ id: string; from_state_id: string; to_state_id: string }[]>(),
      supabase
        .from("contact_categories")
        .select("*")
        .order("sort_order")
        .returns<ContactCategory[]>(),
    ]);

  return (
    <div className="space-y-8">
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
              No existe la fila de configuración (app_settings id=1).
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

      <section className="space-y-4">
        <h2 className="kicker">Directorio de contactos</h2>
        <ContactCategoriesManager
          categories={contactCategories ?? []}
          onCreate={createContactCategory}
          onUpdate={updateContactCategory}
          onDelete={deleteContactCategory}
        />
      </section>
    </div>
  );
}
