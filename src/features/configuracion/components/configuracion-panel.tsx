import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/ui";
import {
  SettingsForm,
  StatesManager,
  ContactCategoriesManager,
  TaxVehicleTypesManager,
  TaxIceBracketsManager,
  TransportRoutesManager,
  HelpLinksManager,
} from "@/features/configuracion/components/subs/settings-parts";
import {
  updateSettings,
  updateQuoteConstants,
  createState,
  addTransition,
  removeTransition,
  createTaxVehicleType,
  updateTaxVehicleType,
  deleteTaxVehicleType,
  createTaxIceBracket,
  updateTaxIceBracket,
  deleteTaxIceBracket,
  updateTransportRoute,
  createTransportRate,
  updateTransportRate,
  deleteTransportRate,
  createGlobalHelpLink,
  updateGlobalHelpLink,
  deleteGlobalHelpLink,
} from "@/features/configuracion/actions/actions";
import {
  createContactCategory,
  updateContactCategory,
  deleteContactCategory,
} from "@/features/contactos/actions";
import type {
  AppSettings,
  ContactCategory,
  HelpLink,
  UserRole,
  TaxVehicleType,
  TaxIceBracket,
  TransportRoute,
  TransportRate,
} from "@/types/database";

export async function ConfiguracionPanel({ role }: { role: UserRole }) {
  const isOwner = role === "owner";
  const supabase = await createClient();

  const [
    { data: settings },
    { data: vStates },
    { data: vTrans },
    { data: contactCategories },
    { data: taxVehicleTypes },
    { data: taxIceBrackets },
    { data: transportRoutesRaw },
    { data: helpLinks },
  ] = await Promise.all([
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
    supabase
      .from("tax_vehicle_types")
      .select("*")
      .order("sort_order")
      .returns<TaxVehicleType[]>(),
    supabase
      .from("tax_ice_brackets")
      .select("*")
      .order("sort_order")
      .returns<TaxIceBracket[]>(),
    supabase
      .from("transport_routes")
      .select("*, rates:transport_rates(*)")
      .order("sort_order")
      .order("sort_order", { referencedTable: "transport_rates" })
      .returns<(TransportRoute & { rates: TransportRate[] })[]>(),
    supabase
      .from("help_links")
      .select("*")
      .is("owner_id", null)
      .order("sort_order")
      .returns<HelpLink[]>(),
  ]);
  const transportRoutes = transportRoutesRaw ?? [];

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

      <section className="space-y-4">
        <h2 className="kicker">Ayudas del cotizador</h2>
        <div className="grid gap-6 lg:grid-cols-2">
          <TaxVehicleTypesManager
            rows={taxVehicleTypes ?? []}
            onCreate={createTaxVehicleType}
            onUpdate={updateTaxVehicleType}
            onDelete={deleteTaxVehicleType}
          />
          <TaxIceBracketsManager
            rows={taxIceBrackets ?? []}
            onCreate={createTaxIceBracket}
            onUpdate={updateTaxIceBracket}
            onDelete={deleteTaxIceBracket}
          />
        </div>
        <TransportRoutesManager
          routes={transportRoutes}
          onUpdateRoute={updateTransportRoute}
          onCreateRate={createTransportRate}
          onUpdateRate={updateTransportRate}
          onDeleteRate={deleteTransportRate}
        />
      </section>

      <section className="space-y-4">
        <h2 className="kicker">Links de ayuda</h2>
        <HelpLinksManager
          rows={helpLinks ?? []}
          onCreate={createGlobalHelpLink}
          onUpdate={updateGlobalHelpLink}
          onDelete={deleteGlobalHelpLink}
        />
      </section>
    </div>
  );
}
