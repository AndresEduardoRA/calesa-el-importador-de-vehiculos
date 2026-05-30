import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireProfile } from "@/lib/auth";
import { PageHeader, BackLink } from "@/components/ui";
import { VehicleForm } from "@/components/vehicle-form";
import { updateVehicle } from "../../actions";
import type {Vehicle } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function EditVehiclePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireProfile();
  const supabase = await createClient();

  const [{ data: vehicle }] = await Promise.all([
    supabase.from("vehicles").select("*").eq("id", id).single(),
  ]);

  if (!vehicle) notFound();

  return (
    <>
      <BackLink href={`/vehiculos/${id}`} label="Volver al vehículo" />
      <PageHeader kicker="Inventario" title={`Editar · ${(vehicle as Vehicle).name}`} />
      <VehicleForm
        action={updateVehicle.bind(null, id)}
        defaults={vehicle as Vehicle}
      />
    </>
  );
}
