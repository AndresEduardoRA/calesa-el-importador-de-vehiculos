"use client";

import {
  ChevronRight,
  FileText,
  Loader2,
  PenLine,
  Search,
  X,
} from "lucide-react";
import type { LinkedVehicle } from "./types";

export function isAuctionUrl(input: string): boolean {
  return (
    input.includes("copart.com") ||
    input.includes("iaai.com") ||
    input.includes("/lot/") ||
    /vehicledetail/i.test(input)
  );
}

interface VehicleSectionProps {
  lotOrUrl: string;
  linkedVehicle: LinkedVehicle | null;
  lookupLoading: boolean;
  lookupError: string | null;
  pendingAuctionUrl: string | null;
  scrapingDone: boolean;
  scrapingStatus: "idle" | "loading" | "done" | "error";
  onLotOrUrlChange: (value: string) => void;
  onLookup: (lotOrUrl: string) => void;
  onStartScraping: () => void;
  onOpenManual: () => void;
  onUnlinkVehicle: () => void;
  onShowScrapedModal: () => void;
}

export function VehicleSection({
  lotOrUrl,
  linkedVehicle,
  lookupLoading,
  lookupError,
  pendingAuctionUrl,
  scrapingDone,
  scrapingStatus,
  onLotOrUrlChange,
  onLookup,
  onStartScraping,
  onOpenManual,
  onUnlinkVehicle,
  onShowScrapedModal,
}: VehicleSectionProps) {
  return (
    <>
      {/* ── Scraping banner ─────────────────────────────────────────────── */}
      {scrapingDone && (
        <button
          type="button"
          onClick={onShowScrapedModal}
          className="flex w-full items-center gap-3 rounded-lg border border-(--color-copper) bg-(--color-copper)/5 px-4 py-3 text-left transition-colors hover:bg-(--color-copper)/10"
        >
          <FileText size={16} className="shrink-0 text-(--color-copper)" />
          <span className="text-sm font-medium text-(--color-copper)">
            Vehículo listo para revisar — clic para confirmar datos
          </span>
          <ChevronRight
            size={14}
            className="ml-auto shrink-0 text-(--color-copper)"
          />
        </button>
      )}

      {/* ── Vehículo ────────────────────────────────────────────────────── */}
      <div className="card p-5">
        <h2 className="mb-1 font-semibold">Vehículo (opcional)</h2>
        <p className="mb-3 text-sm text-(--color-ink-soft)">
          Lote o URL de Copart/IAAI para vincular la cotización.
        </p>
        <div className="flex gap-2">
          <input
            className="input flex-1"
            placeholder="Número de lote o URL de Copart/IAAI…"
            value={lotOrUrl}
            onChange={(e) => onLotOrUrlChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onLookup(lotOrUrl)}
          />
          <button
            type="button"
            onClick={() => onLookup(lotOrUrl)}
            disabled={lookupLoading || !lotOrUrl.trim()}
            className="btn btn-copper shrink-0 gap-1.5"
          >
            {lookupLoading ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Search size={14} />
            )}
            Buscar
          </button>
        </div>

        {/* Not found — offer scrape or manual creation */}
        {pendingAuctionUrl && (
          <div className="mt-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 space-y-2">
            <p className="text-sm text-(--color-ink-soft)">
              Vehículo no encontrado en la base de datos.
            </p>
            <div className="flex flex-wrap gap-2">
              {isAuctionUrl(pendingAuctionUrl) && (
                <button
                  type="button"
                  onClick={onStartScraping}
                  className="btn btn-copper btn-sm gap-1.5"
                >
                  <FileText size={13} />
                  Importar datos de Copart/IAAI
                </button>
              )}
              <button
                type="button"
                onClick={onOpenManual}
                className="btn btn-ghost btn-sm gap-1.5"
              >
                <PenLine size={13} />
                Crear manualmente
              </button>
            </div>
          </div>
        )}

        {lookupError && !pendingAuctionUrl && (
          <p className="mt-2 text-sm text-(--color-ink-soft)">{lookupError}</p>
        )}
        {scrapingStatus === "loading" && (
          <div className="mt-3 flex items-center gap-2 text-sm text-(--color-ink-soft)">
            <Loader2 size={13} className="animate-spin" />
            Importando desde Copart/IAAI…
          </div>
        )}
        {scrapingStatus === "error" && (
          <p className="mt-2 text-sm text-(--color-rust)">
            No se pudo importar el vehículo.
          </p>
        )}
        {linkedVehicle && (
          <div className="mt-3 flex items-start gap-3 rounded-lg border border-(--color-line) p-3">
            {linkedVehicle.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={linkedVehicle.image_url}
                alt=""
                className="h-16 w-24 shrink-0 rounded-md object-cover"
              />
            )}
            <div className="flex-1 min-w-0">
              <p className="truncate font-semibold leading-snug">
                {linkedVehicle.name}
              </p>
              <p className="text-sm text-(--color-ink-soft)">
                Lote {linkedVehicle.lot}
              </p>
            </div>
            <button
              type="button"
              onClick={onUnlinkVehicle}
              className="btn btn-ghost btn-sm shrink-0"
              title="Desvincular"
            >
              <X size={14} />
            </button>
          </div>
        )}
      </div>
    </>
  );
}
