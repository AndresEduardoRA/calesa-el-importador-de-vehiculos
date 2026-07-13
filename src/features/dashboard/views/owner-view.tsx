import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/ui";
import type { Vehicle } from "@/types/database";
import { RecentVehiclesCard } from "../components/recent-vehicles-card";
import { StateDistribution } from "../components/state-distribution";

/** Perspectiva DUEÑO: vehículos recientes + inventario por estado. */
export async function OwnerDashboard() {
  const supabase = await createClient();

  const [vRes, sRes] = await Promise.all([
    supabase
      .from("vehicles")
      .select(
        "id, name, lot, year, price, image_url, current_state_id, created_at",
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("vehicle_states").select("*").order("sort_order"),
  ]);

  const recentVehicles = (vRes.data ?? []) as Partial<Vehicle>[];
  const states = vRes.error ? [] : (sRes.data ?? []);
  const stateMap = new Map(states.map((s) => [s.id, s]));

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {/* Vehículos recientes (col-span-2) */}
      <div className="lg:col-span-2 space-y-6">
        <RecentVehiclesCard vehicles={recentVehicles} stateMap={stateMap} />
      </div>

      {/* Inventario por estado */}
      <div className="space-y-6">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Inventario por estado</h2>
          <StateDistribution states={states} />
        </Card>
      </div>
    </div>
  );
}
