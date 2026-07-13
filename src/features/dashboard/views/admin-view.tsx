import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/ui";
import { DollarInputs } from "@/features/configuracion/components/subs/dollar-inputs";
import { ConfiguracionModal } from "@/features/configuracion/components/subs/configuracion-modal";
import { ConfiguracionPanel } from "@/features/configuracion/components/configuracion-panel";
import PortsMap from "@/features/configuracion/components/ports-map";
import type { AppSettings, Port, FollowUp, Profile } from "@/types/database";
import { RemindersCard } from "../components/reminders-card";
import { StateDistribution } from "../components/state-distribution";

/** Perspectiva ADMIN: mapa de puertos, recordatorios, dólar, inventario, config. */
export async function AdminDashboard({ profile }: { profile: Profile }) {
  const supabase = await createClient();

  const [statesRes, remindersRes, settingsRes, portsRes] = await Promise.all([
    supabase.from("vehicle_states").select("*").order("sort_order"),
    supabase
      .from("follow_ups")
      .select("*")
      .eq("advisor_id", profile.id)
      .eq("is_reminder", true)
      .eq("status", "pending")
      .is("deleted_at", null)
      .order("reminder_at", { ascending: true })
      .limit(5),
    supabase
      .from("app_settings")
      .select("quote_official_dollar, quote_blue_dollar, quote_exchange_mode")
      .eq("id", 1)
      .maybeSingle<AppSettings>(),
    supabase.from("ports").select("*").order("name").returns<Port[]>(),
  ]);

  const states = statesRes.data ?? [];
  const myReminders = (remindersRes.data ?? []) as FollowUp[];
  const settings = settingsRes.data;
  const adminPorts = portsRes.data ?? [];

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* PortsMap (col-span-2) */}
      <div className="lg:col-span-2">
        <Card className="overflow-hidden p-4">
          <PortsMap userId={profile.id} initialPorts={adminPorts} />
        </Card>
      </div>

      {/* Panel derecho */}
      <div className="space-y-6">
        <RemindersCard reminders={myReminders} />

        {/* Inputs de dólar */}
        <Card className="p-5">
          {settings ? (
            <DollarInputs
              initialOfficial={settings.quote_official_dollar}
              initialBlue={settings.quote_blue_dollar}
              exchangeMode={
                (settings.quote_exchange_mode as
                  | "official"
                  | "blue"
                  | "both") ?? "both"
              }
            />
          ) : (
            <p className="text-sm text-(--color-ink-faint)">
              Sin configuración de dólar.
            </p>
          )}
        </Card>

        {/* Inventario por estado */}
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Inventario por estado</h2>
          <StateDistribution states={states} />
        </Card>

        {/* Ver configuración completa */}
        <Card className="p-3">
          <ConfiguracionModal panel={<ConfiguracionPanel role="admin" />} />
        </Card>
      </div>
    </div>
  );
}
