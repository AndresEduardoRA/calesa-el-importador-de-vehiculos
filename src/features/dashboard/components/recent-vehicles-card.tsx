import Link from "next/link";
import { Car, ArrowUpRight } from "lucide-react";
import { Card, StatePill, EmptyState } from "@/components/ui/ui";
import type { Vehicle } from "@/types/database";

/** Card "Vehículos recientes" — usada por la perspectiva owner. */
export function RecentVehiclesCard({
  vehicles,
  stateMap,
}: {
  vehicles: Partial<Vehicle>[];
  stateMap: Map<string, { id: string; name: string; color: string }>;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-(--color-line) px-5 py-3.5">
        <h2 className="font-semibold">Vehículos recientes</h2>
        <Link
          href="/vehiculos"
          className="flex items-center gap-1 text-sm text-(--color-copper) hover:underline"
        >
          Ver todos <ArrowUpRight size={14} />
        </Link>
      </div>
      {vehicles.length === 0 ? (
        <div className="p-5">
          <EmptyState
            title="Sin vehículos aún"
            description="Cuando registres vehículos aparecerán aquí."
          />
        </div>
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {vehicles.map((v) => {
            const st = v.current_state_id
              ? stateMap.get(v.current_state_id)
              : null;
            return (
              <li key={v.id}>
                <Link
                  href={`/vehiculos/${v.id}`}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-(--color-surface-2)"
                >
                  <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-(--color-surface-2)">
                    {v.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={v.image_url}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Car size={18} className="text-(--color-ink-faint)" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{v.name}</p>
                    <p className="text-xs text-(--color-ink-faint)">
                      Lote {v.lot} · {v.year ?? "—"}
                    </p>
                  </div>
                  <StatePill name={st?.name ?? null} color={st?.color} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
