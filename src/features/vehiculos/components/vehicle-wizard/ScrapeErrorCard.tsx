"use client";

import { RefreshCw, Pencil, Link2 } from "lucide-react";
import { Card } from "@/components/ui/ui";

export function ScrapeErrorCard({
  onRetry,
  onManualEntry,
  onTryAnotherUrl,
}: {
  onRetry: () => void;
  onManualEntry: () => void;
  onTryAnotherUrl: () => void;
}) {
  return (
    <Card className="p-6">
      <h2 className="mb-1 font-semibold text-(--color-rust)">
        No fue posible importar los datos
      </h2>
      <p className="mb-5 text-sm text-(--color-ink-soft)">
        No se pudieron obtener los datos del vehículo automáticamente. Puedes
        reintentar, usar otra URL o ingresar los datos manualmente.
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={onRetry} className="btn btn-ghost">
          <RefreshCw size={16} />
          Reintentar
        </button>
        <button onClick={onTryAnotherUrl} className="btn btn-ghost">
          <Link2 size={16} />
          Otra URL
        </button>
        <button onClick={onManualEntry} className="btn btn-copper">
          <Pencil size={16} />
          Ingresar manualmente
        </button>
      </div>
    </Card>
  );
}
