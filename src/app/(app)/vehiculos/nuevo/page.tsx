import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, BackLink } from "@/components/ui";
import { VehicleCreationWizard } from "@/components/vehicle-creation-wizard";
import { createVehicle } from "../actions";
import type { StateRow } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function NewVehiclePage() {
  await requireProfile();
  const supabase = await createClient();
  const { data: states } = await supabase
    .from("vehicle_states")
    .select("*")
    .order("sort_order");

  return (
    <>
      <BackLink href="/vehiculos" label="Volver a vehículos" />
      <PageHeader kicker="Inventario" title="Nuevo vehículo" />
      <VehicleCreationWizard
        action={createVehicle}
        states={(states as StateRow[]) ?? []}
      />
    </>
  );
}
