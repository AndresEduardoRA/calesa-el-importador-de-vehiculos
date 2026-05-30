import { redirect } from "next/navigation";
import Image from "next/image";
import { Car } from "lucide-react";
import { getClientSession } from "@/lib/client-session";
import { createAdminClient } from "@/lib/supabase/admin";
import { EmptyState } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function ClienteVehiculosPage() {
  const session = await getClientSession();
  if (!session) redirect("/auth/login?reason=expired");

  const supabase = createAdminClient();

  const { data: vehicleLeads } = await supabase
    .from("vehicle_leads")
    .select(
      `
      is_active,
      vehicles (
        id,
        name,
        lot,
        year,
        color,
        image_url,
        current_state_id,
        transmission
      )
    `,
    )
    .eq("lead_id", session.lead_id)
    .eq("is_active", true);

  const { data: states } = await supabase
    .from("vehicle_states")
    .select("id, name, color");

  const stateById = new Map((states ?? []).map((s) => [s.id, s]));

  type VehicleRow = {
    id: string;
    name: string;
    lot: string;
    year: number | null;
    color: string | null;
    image_url: string | null;
    current_state_id: string | null;
    transmission: string | null;
  };

  const vehicles = (vehicleLeads ?? [])
    .map((vl) => {
      const v = vl.vehicles;
      if (!v) return null;
      const row = (Array.isArray(v) ? v[0] : v) as unknown as VehicleRow;
      return row ?? null;
    })
    .filter(Boolean) as VehicleRow[];

  if (vehicles.length === 0) {
    return (
      <div
        className="space-y-4"
        style={{ animation: "fade-up 0.4s ease both" }}
      >
        <h1 className="text-2xl font-bold text-(--color-ink)">
          Mis vehículos
        </h1>
        <EmptyState
          icon={<Car size={32} />}
          title="Sin vehículos vinculados"
          description="Tu asesor vinculará los vehículos de tu importación aquí."
        />
      </div>
    );
  }

  return (
    <div
      className="space-y-6"
      style={{ animation: "fade-up 0.4s ease both" }}
    >
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-(--color-ink)">
          Mis vehículos
        </h1>
        <span className="rounded-full border border-(--color-line) bg-(--color-surface) px-3 py-1 text-xs font-medium text-(--color-ink-faint)">
          {vehicles.length} {vehicles.length === 1 ? "unidad" : "unidades"}
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {vehicles.map((v) => {
          if (!v) return null;
          const st = v.current_state_id
            ? stateById.get(v.current_state_id)
            : null;
          return (
            <div
              key={v.id}
              className="overflow-hidden rounded-3xl border border-(--color-line) bg-(--color-surface)"
            >
              <div className="relative aspect-4/3 w-full bg-(--color-surface-2)">
                {v.image_url ? (
                  <Image
                    src={v.image_url}
                    alt={v.name}
                    fill
                    unoptimized
                    className="object-cover"
                    sizes="(max-width: 768px) 100vw, 50vw"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                    <Car size={36} />
                  </div>
                )}
                {st && (
                  <span
                    className="absolute right-3 top-3 badge border-transparent text-xs font-semibold"
                    style={{ background: st.color, color: "#fff" }}
                  >
                    {st.name}
                  </span>
                )}
              </div>
              <div className="p-5">
                <p className="text-xs text-(--color-ink-faint)">
                  Lote {v.lot}
                </p>
                <h3 className="mt-1 font-semibold text-(--color-ink)">
                  {v.name}
                </h3>
                <p className="mt-1 text-sm text-(--color-ink-soft)">
                  {[v.year, v.color, v.transmission]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
