"use client";

import { useRef, useState } from "react";
import {
  ChevronRight,
  FileText,
  Loader2,
  PenLine,
  Pencil,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { LinkedVehicle } from "./types";
import { LeadCombobox } from "./LeadCombobox";

import type { WizardState } from "./types";
import type { WizardUpdate } from "./wizard-view-types";

type SelectedLead = { id: string; name: string } | null;

const QUOTE_KINDS = [
  { key: "preliminary", label: "Preventa" },
  { key: "final", label: "Final (con invoice)" },
] as const;

export function isAuctionUrl(input: string): boolean {
  return (
    input.includes("copart.com") ||
    input.includes("iaai.com") ||
    input.includes("/lot/") ||
    /vehicledetail/i.test(input)
  );
}

type SearchResult = Pick<LinkedVehicle, "id" | "lot" | "name" | "image_url">;

interface VehicleSectionProps {
  state: WizardState;
  update: WizardUpdate;
  selectedLead: SelectedLead;
  onLeadChange: (lead: SelectedLead) => void;
  // ---
  title: string;
  linkedVehicle: LinkedVehicle | null;
  searchResults: SearchResult[];
  isSearching: boolean;
  pendingAuctionUrl: string | null;
  scrapingDone: boolean;
  scrapingStatus: "idle" | "loading" | "done" | "error";
  onTitleChange: (value: string) => void;
  onSelectVehicle: (vehicle: SearchResult) => void;
  onStartScraping: () => void;
  onOpenManual: () => void;
  onUnlinkVehicle: () => void;
  onEditVehicle: () => void;
  onShowScrapedModal: () => void;
  onSaveTitleOnly: () => void;
}

export function VehicleSection({
  state,
  update,
  selectedLead,
  onLeadChange,
  // ---
  title,
  linkedVehicle,
  searchResults,
  isSearching,
  pendingAuctionUrl,
  scrapingDone,
  scrapingStatus,
  onTitleChange,
  onSelectVehicle,
  onStartScraping,
  onOpenManual,
  onUnlinkVehicle,
  onEditVehicle,
  onShowScrapedModal,
  onSaveTitleOnly,
}: VehicleSectionProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const trimmed = title.trim();
  const isUrl = isAuctionUrl(trimmed);
  const hasValue = title.length > 0;
  const showDropdown =
    dropdownOpen && !linkedVehicle && trimmed.length >= 2 && !isUrl;
  const hasDropdownContent =
    isSearching || searchResults.length > 0 || trimmed.length >= 2;

  function handleBlur(e: React.FocusEvent) {
    if (dropdownRef.current?.contains(e.relatedTarget as Node)) return;
    setDropdownOpen(false);
  }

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

      {/* ── Título ──────────────────────────────────────────────────────── */}
      <div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft) mb-3">
            Título de cotización
          </p>

          <div>
            <div className="card p-5 space-y-3">
              <h2 className="font-semibold">Cliente / lead (opcional)</h2>
              <LeadCombobox value={selectedLead} onChange={onLeadChange} />

              {/* Tipo de cotización */}
              <div>
                <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
                  Tipo de cotización
                </p>
                <div className="flex gap-2">
                  {QUOTE_KINDS.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => update({ kind: key })}
                      className={cn(
                        "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                        state.kind === key
                          ? "border-(--color-copper) bg-(--color-copper) text-white"
                          : "border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Datos de invoice — solo cuando kind === "final" */}
              {state.kind === "final" && (
                <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                    Datos de invoice
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="label">N° Invoice</label>
                      <input
                        className="input"
                        placeholder="INV-12345"
                        value={state.invoice_number}
                        onChange={(e) =>
                          update({ invoice_number: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="label">Fecha invoice</label>
                      <input
                        className="input"
                        type="date"
                        value={state.invoice_date}
                        onChange={(e) =>
                          update({ invoice_date: e.target.value })
                        }
                      />
                    </div>
                    <div>
                      <label className="label">Monto invoice (USD)</label>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={state.invoice_amount_usd ?? ""}
                        onChange={(e) =>
                          update({
                            invoice_amount_usd: e.target.value
                              ? Number(e.target.value)
                              : null,
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className="label">URL invoice</label>
                      <input
                        className="input"
                        type="url"
                        placeholder="https://…"
                        value={state.invoice_url}
                        onChange={(e) =>
                          update({ invoice_url: e.target.value })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Input con estilo XCell azul + dropdown */}
        <div className="relative">
          {/* XCell-style container */}
          <div
            className={cn(
              "group relative flex h-11 w-full items-center rounded-md border transition-colors",
              "border-blue-300/70 bg-blue-50 hover:bg-blue-100",
              "dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35",
              "hover:border-(--color-copper) focus-within:border-(--color-copper)",
              "focus-within:ring-1 focus-within:ring-(--color-copper)",
            )}
          >
            {/* Floating label — same mechanic as XCell */}
            <span
              className={cn(
                "pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out",
                hasValue
                  ? "top-0 max-w-[88%] -translate-y-1/2 bg-(--color-surface) px-1 text-[11px] font-medium text-(--color-copper)"
                  : cn(
                      "top-1/2 max-w-[58%] -translate-y-1/2 text-sm text-(--color-ink-soft)",
                      "group-hover:top-0 group-hover:max-w-[88%] group-hover:-translate-y-1/2 group-hover:bg-(--color-surface) group-hover:px-1 group-hover:text-[11px] group-hover:font-medium group-hover:text-(--color-copper)",
                      "group-focus-within:top-0 group-focus-within:max-w-[88%] group-focus-within:-translate-y-1/2 group-focus-within:bg-(--color-surface) group-focus-within:px-1 group-focus-within:text-[11px] group-focus-within:font-medium group-focus-within:text-(--color-copper)",
                    ),
              )}
            >
              Título
            </span>

            <input
              type="text"
              className="h-full w-full rounded-md bg-transparent pl-3 pr-3 text-sm font-medium outline-none"
              placeholder={
                dropdownOpen || hasValue
                  ? "Ej. 2023 Toyota Camry SE, lote 12345678…"
                  : ""
              }
              value={title}
              onChange={(e) => {
                onTitleChange(e.target.value);
                setDropdownOpen(true);
              }}
              onFocus={() => setDropdownOpen(true)}
              onBlur={handleBlur}
            />
          </div>

          {/* Dropdown de resultados */}
          {showDropdown && hasDropdownContent && (
            <div
              ref={dropdownRef}
              className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-(--color-line) bg-(--color-surface) shadow-lg"
            >
              {isSearching && (
                <div className="flex items-center gap-2 px-3 py-2.5 text-sm text-(--color-ink-soft)">
                  <Loader2 size={13} className="animate-spin" />
                  Buscando…
                </div>
              )}

              {!isSearching && searchResults.length > 0 && (
                <ul>
                  {searchResults.map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onSelectVehicle(v);
                          setDropdownOpen(false);
                        }}
                        className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-(--color-surface-2)"
                      >
                        {v.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={v.image_url}
                            alt=""
                            className="h-9 w-14 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <div className="h-9 w-14 shrink-0 rounded bg-(--color-surface-2)" />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {v.name}
                          </p>
                          <p className="text-xs text-(--color-ink-soft)">
                            Lote {v.lot}
                          </p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {!isSearching &&
                searchResults.length === 0 &&
                trimmed.length >= 2 && (
                  <div className="space-y-1 p-2">
                    <p className="px-1 text-xs text-(--color-ink-soft)">
                      Sin coincidencias en la BD
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onOpenManual();
                          setDropdownOpen(false);
                        }}
                        className="btn btn-ghost btn-sm gap-1.5"
                      >
                        <PenLine size={13} />
                        Crear vehículo manualmente
                      </button>
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onSaveTitleOnly();
                          setDropdownOpen(false);
                        }}
                        className="btn btn-ghost btn-sm"
                      >
                        Guardar solo el título
                      </button>
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>

        {/* URL de subasta detectada */}
        {isUrl && !linkedVehicle && pendingAuctionUrl && (
          <div className="mt-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 space-y-2">
            <p className="text-sm text-(--color-ink-soft)">
              Link de subasta detectado — ¿cómo quieres importar el vehículo?
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onStartScraping}
                className="btn btn-copper btn-sm gap-1.5"
              >
                <FileText size={13} />
                Importar datos de Copart/IAAI
              </button>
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

        {/* Estado scraping */}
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

        {/* Vehículo vinculado */}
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
              <p className="truncate text-xs text-(--color-ink-soft)">
                Vinculado · Lote {linkedVehicle.lot}
              </p>
              <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                El título es editable arriba. El ID del vehículo se mantiene.
              </p>
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={onEditVehicle}
                className="btn btn-ghost btn-sm"
                title="Editar vehículo"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                onClick={onUnlinkVehicle}
                className="btn btn-ghost btn-sm"
                title="Desvincular"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
