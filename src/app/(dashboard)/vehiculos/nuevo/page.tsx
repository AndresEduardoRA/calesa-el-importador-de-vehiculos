import { requireProfile } from "@/lib/auth";
import { PageHeader, BackLink } from "@/components/ui/ui";
import { VehicleCreationWizard } from "@/features/vehiculos/components/vehicle-creation-wizard";
import { createVehicle } from "../../../../features/vehiculos/actions/actions";

export const dynamic = "force-dynamic";

export default async function NewVehiclePage() {
  await requireProfile();

  return (
    <>
      <BackLink href="/vehiculos" label="Volver a vehículos" />
      <PageHeader kicker="Inventario" title="Nuevo vehículo" />
      <VehicleCreationWizard action={createVehicle} />
    </>
  );
}
