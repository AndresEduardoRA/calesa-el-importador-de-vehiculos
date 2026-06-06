"use client";

import { Loader2, Search, X } from "lucide-react";
import type { ScrapingStatus } from "@/lib/stores/scraping-store";
import type { WizardState } from "./types";

export function Step1Vehicle({
  state,
  lookupLoading,
  lookupError,
  scrapingStatus,
  onUpdate,
  onLookup,
}: {
  state: WizardState;
  lookupLoading: boolean;
  lookupError: string | null;
  scrapingStatus: ScrapingStatus;
  onUpdate: (u: Partial<WizardState>) => void;
  onLookup: (lotOrUrl: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="card p-5">
        <h2 className="mb-1 font-semibold">Vehículo (opcional)</h2>
        <p className="mb-4 text-sm text-(--color-ink-soft)">
          Ingresa el número de lote o URL de Copart para vincular la cotización.
          Puedes avanzar sin vincular.
        </p>

        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder="Número de lote o URL de Copart…"
            value={state.lotOrUrl}
            onChange={(e) => onUpdate({ lotOrUrl: e.target.value })}
            onKeyDown={(e) => e.key === "Enter" && onLookup(state.lotOrUrl)}
          />
          <button
            type="button"
            onClick={() => onLookup(state.lotOrUrl)}
            disabled={lookupLoading || !state.lotOrUrl.trim()}
            className="btn btn-copper gap-1.5 shrink-0"
          >
            {lookupLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Search size={14} />
            )}
            Buscar
          </button>
        </div>

        {lookupError && (
          <p className="mt-2 text-sm text-(--color-ink-soft)">{lookupError}</p>
        )}

        {scrapingStatus === "loading" && (
          <div className="mt-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
            <Loader2 size={13} className="animate-spin" />
            Importando desde Copart… puedes avanzar al siguiente paso mientras carga.
          </div>
        )}
        {scrapingStatus === "error" && (
          <p className="mt-2 text-sm text-(--color-rust)">
            No se pudo importar el vehículo desde Copart.
          </p>
        )}
      </div>

      {state.linkedVehicle && (
        <div className="card p-4">
          <div className="flex items-start gap-3">
            {state.linkedVehicle.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={state.linkedVehicle.image_url}
                alt=""
                className="h-20 w-28 shrink-0 rounded-lg object-cover"
              />
            )}
            <div className="flex-1 min-w-0 space-y-0.5">
              <p className="font-semibold leading-snug truncate">
                {state.linkedVehicle.name}
              </p>
              <p className="text-sm text-(--color-ink-soft)">
                Lote {state.linkedVehicle.lot}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdate({ linkedVehicle: null })}
              className="btn btn-ghost btn-sm shrink-0"
              title="Desvincular"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {!state.linkedVehicle && !state.lotOrUrl && (
        <p className="text-center text-sm text-(--color-ink-faint)">
          Si omites este paso, puedes agregar el lote en cualquier momento desde
          los pasos siguientes.
        </p>
      )}
    </div>
  );
}
