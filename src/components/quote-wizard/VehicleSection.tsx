"use client";

import { useRef, useState } from "react";
import {
  ChevronRight,
  FileCheck,
  FileText,
  Loader2,
  PenLine,
  Pencil,
  Receipt,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { lookupVehicleByLot } from "@/app/(app)/cotizaciones/nuevo/actions";
import type { LinkedVehicle } from "./types";
import { LeadCombobox } from "./LeadCombobox";

import type { WizardState } from "./types";
import type { WizardUpdate } from "./wizard-view-types";
import { Modal } from "../modal";

type SelectedLead = { id: string; name: string } | null;

export function isAuctionUrl(input: string): boolean {
  return (
    input.includes("copart.com") ||
    input.includes("iaai.com") ||
    input.includes("/lot/") ||
    /vehicledetail/i.test(input)
  );
}

type SearchResult = Pick<LinkedVehicle, "id" | "lot" | "name" | "image_url"> & { vehicleIncomplete?: boolean };

interface VehicleSectionProps {
  state: WizardState;
  update: WizardUpdate;
  selectedLead: SelectedLead;
  onLeadChange: (lead: SelectedLead) => void;
  // ---
  title: string;
  linkedVehicle: LinkedVehicle | null;
  vehicleIncomplete?: boolean;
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
  vehicleIncomplete,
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
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [iaaiStatus, setIaaiStatus] = useState<"idle" | "loading" | "not_found">("idle");
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isIaaiUrl = !!pendingAuctionUrl && (
    pendingAuctionUrl.includes("iaai.com") ||
    /vehicledetail/i.test(pendingAuctionUrl)
  );

  async function handleIaaiAutoSelect() {
    if (!pendingAuctionUrl) return;
    const match = pendingAuctionUrl.match(/\/VehicleDetail\/(\d+)/i);
    const lot = match?.[1];
    if (!lot) return;
    setIaaiStatus("loading");
    const { vehicle } = await lookupVehicleByLot(lot);
    if (vehicle) {
      onSelectVehicle({ ...vehicle, vehicleIncomplete: true });
      setIaaiStatus("idle");
    } else {
      setIaaiStatus("not_found");
    }
  }

  const trimmed = title.trim();
  const isUrl = isAuctionUrl(trimmed);
  const hasValue = title.length > 0;
  const showDropdown =
    dropdownOpen && !linkedVehicle && trimmed.length >= 2 && !isUrl;
  const hasDropdownContent =
    isSearching || searchResults.length > 0 || trimmed.length >= 2;

  const isFinal = state.kind === "final";
  const invoiceComplete =
    isFinal &&
    Boolean(
      state.invoice_number &&
      state.invoice_date &&
      state.invoice_amount_usd &&
      state.invoice_url,
    );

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
        <div className="flex flex-row-reverseCotizador de importación items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            {/* <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
              Título de cotización
            </p> */}
            {/* Switch preventa / final */}
            <button
              type="button"
              onClick={() =>
                update({
                  kind: state.kind === "preliminary" ? "final" : "preliminary",
                })
              }
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                state.kind === "preliminary"
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : "border-green-200 bg-green-50 text-green-700",
              )}
            >
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  state.kind === "preliminary" ? "bg-blue-500" : "bg-green-500",
                )}
              />

              <span>{state.kind === "preliminary" ? "Preventa" : "Final"}</span>
            </button>
          </div>

          {/* Toolbar: cliente + switch + invoice */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Client button */}
            <button
              type="button"
              onClick={() => setClientModalOpen(true)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                selectedLead
                  ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400"
                  : "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400",
              )}
            >
              {selectedLead ? <UserCheck size={14} /> : <User size={14} />}
              <span className="max-w-35 truncate">
                {selectedLead ? selectedLead.name : "Sin cliente"}
              </span>
              {!selectedLead && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
              )}
            </button>

            {/* Invoice button — solo cuando kind === "final" */}
            {isFinal && (
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(true)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors",
                  invoiceComplete
                    ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-900/20 dark:text-green-400"
                    : "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-700 dark:bg-orange-900/20 dark:text-orange-400",
                )}
              >
                {invoiceComplete ? (
                  <FileCheck size={14} />
                ) : (
                  <Receipt size={14} />
                )}
                <span>Invoice</span>
                {!invoiceComplete && (
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-500" />
                )}
              </button>
            )}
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
            {/* Floating label */}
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
            {isIaaiUrl ? (
              <>
                <p className="text-sm text-(--color-ink-soft)">
                  Link de IAAI detectado — busca el vehículo por lote en la base de datos.
                </p>
                {iaaiStatus === "not_found" && (
                  <p className="text-sm text-(--color-rust)">
                    No se encontró el vehículo en la BD. Créalo manualmente.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleIaaiAutoSelect}
                    disabled={iaaiStatus === "loading"}
                    className="btn btn-copper btn-sm gap-1.5"
                  >
                    {iaaiStatus === "loading" ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <FileText size={13} />
                    )}
                    Buscar vehículo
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
              </>
            ) : (
              <>
                <p className="text-sm text-(--color-ink-soft)">
                  Link de Copart detectado — ¿cómo quieres importar el vehículo?
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onStartScraping}
                    className="btn btn-copper btn-sm gap-1.5"
                  >
                    <FileText size={13} />
                    Importar datos de Copart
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
              </>
            )}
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
              {vehicleIncomplete && (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-orange-500">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
                  Faltan datos del vehículo
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-1">
              <button
                type="button"
                onClick={onEditVehicle}
                className={cn(
                  "btn btn-ghost btn-sm relative",
                  vehicleIncomplete && "text-orange-500",
                )}
                title={
                  vehicleIncomplete
                    ? "Editar vehículo (faltan datos)"
                    : "Editar vehículo"
                }
              >
                <Pencil size={14} />
                {vehicleIncomplete && (
                  <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-500 ring-1 ring-(--color-surface)" />
                )}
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

      {/* ── Modal: asignar cliente ─────────────────────────────────────────
           Custom overlay (no overflow-hidden) so the LeadCombobox
           absolute dropdown is not clipped by the container.          */}
      {clientModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          onClick={() => setClientModalOpen(false)}
        >
          <div className="fixed inset-0 bg-black/50" />
          <div
            className="relative z-10 w-full max-w-sm rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-(--color-line) p-4">
              <h2 className="font-semibold">Asignar cliente / lead</h2>
              <button
                type="button"
                onClick={() => setClientModalOpen(false)}
                className="btn btn-ghost btn-sm"
                aria-label="Cerrar"
              >
                <X size={14} />
              </button>
            </div>
            <div className="p-4 pb-6">
              <LeadCombobox
                value={selectedLead}
                onChange={(lead) => {
                  onLeadChange(lead);
                  if (lead) setClientModalOpen(false);
                }}
              />
              {selectedLead && (
                <button
                  type="button"
                  onClick={() => {
                    onLeadChange(null);
                    setClientModalOpen(false);
                  }}
                  className="mt-3 w-full text-center text-sm text-red-500 hover:text-red-600"
                >
                  Quitar cliente asignado
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: datos de invoice ──────────────────────────────────────── */}
      <Modal
        open={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        title="Datos de invoice"
        size="sm"
      >
        <div className="space-y-3">
          <div>
            <label className="label">N° Invoice</label>
            <input
              className="input"
              placeholder="INV-12345"
              value={state.invoice_number}
              onChange={(e) => update({ invoice_number: e.target.value })}
            />
          </div>
          <div>
            <label className="label">Fecha invoice</label>
            <input
              className="input"
              type="date"
              value={state.invoice_date}
              onChange={(e) => update({ invoice_date: e.target.value })}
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
              onChange={(e) => update({ invoice_url: e.target.value })}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => setInvoiceModalOpen(false)}
          className="btn btn-copper mt-4 w-full"
        >
          Listo
        </button>
      </Modal>
      {/* {invoiceModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-4"
          onClick={() => setInvoiceModalOpen(false)}
        >
          <div className="fixed inset-0 bg-black/40" />
          <div
            className="relative z-10 w-full max-w-sm rounded-2xl bg-(--color-surface) p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-semibold">Datos de invoice</h3>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="btn btn-ghost btn-sm"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="label">N° Invoice</label>
                <input
                  className="input"
                  placeholder="INV-12345"
                  value={state.invoice_number}
                  onChange={(e) => update({ invoice_number: e.target.value })}
                />
              </div>
              <div>
                <label className="label">Fecha invoice</label>
                <input
                  className="input"
                  type="date"
                  value={state.invoice_date}
                  onChange={(e) => update({ invoice_date: e.target.value })}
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
                  onChange={(e) => update({ invoice_url: e.target.value })}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInvoiceModalOpen(false)}
              className="btn btn-copper mt-4 w-full"
            >
              Listo
            </button>
          </div>
        </div>
      )} */}
    </>
  );
}
