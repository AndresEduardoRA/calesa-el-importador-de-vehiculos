"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import Link from "next/link";
import { toPng } from "html-to-image";
import {
  Car,
  User2,
  ChevronDown,
  ChevronUp,
  Copy,
  Flag,
  ExternalLink,
  EyeOff,
  ShieldX,
  Trash2,
  FileText,
  Clipboard,
  Loader2,
} from "lucide-react";
import { Modal } from "@/components/modal";
import { fmtUsd, fmtBob, relativeTime } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import { QuoteExportCard } from "@/components/quote-export-card";
import { buildExportData } from "@/components/quote-list-item";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import type { QuoteExportData } from "@/components/quote-export-card";

const VEHICLE_TYPE_LABELS: Record<string, string> = {
  auto: "Auto",
  moto: "Moto",
  hybrid: "Híbrido",
  usa_chile: "USA → Chile",
};

function snapNum(snap: Record<string, unknown> | null, key: string): number | undefined {
  const v = snap?.[key];
  return typeof v === "number" ? v : undefined;
}

function snapStr(snap: Record<string, unknown> | null, key: string): string | undefined {
  const v = snap?.[key];
  return typeof v === "string" ? v : undefined;
}

const STATUS_CLASS: Record<string, string> = {
  active: "badge",
  reported: "badge badge-rust",
  hidden: "badge",
  invalid: "badge badge-rust",
};
const STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  reported: "Reportada",
  hidden: "Oculta",
  invalid: "Inválida",
};
const KIND_LABEL: Record<string, string> = {
  preliminary: "Preventa",
  final: "Final",
};

type ActionResult = Promise<{ ok?: boolean; error?: string }>;

// ── Copy export card image + vehicle text to clipboard ────────────────────────

function useCopyVehicle(quote: QuoteWithLinks) {
  const [copying, setCopying] = useState(false);
  const [renderForCopy, setRenderForCopy] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);

  useEffect(() => {
    fetch("/img/logo-text.png")
      .then((r) => r.blob())
      .then((blob) => {
        const reader = new FileReader();
        reader.onloadend = () => setLogoBase64(reader.result as string);
        reader.readAsDataURL(blob);
      })
      .catch(() => {});
  }, []);

  const copy = useCallback(() => {
    if (copying) return;
    if (!quote.vehicle) { toast.error("No hay vehículo vinculado"); return; }
    setCopying(true);
    setRenderForCopy(true);
  }, [copying, quote.vehicle]);

  useEffect(() => {
    if (!renderForCopy) return;
    let raf1: number, raf2: number;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(async () => {
        const node = exportRef.current;
        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          setRenderForCopy(false);
          setCopying(false);
          return;
        }
        const v = quote.vehicle!;
        const lines: string[] = [v.name];
        if (v.lot) lines.push(`Lote: ${v.lot}`);
        if (v.auction_date) lines.push(`Subasta: ${v.auction_date}`);
        if (v.source_url) lines.push(`Fuente: ${v.source_url}`);
        const text = lines.join("\n");
        try {
          const dataUrl = await toPng(node, {
            cacheBust: true,
            pixelRatio: 2,
            width: node.scrollWidth,
            height: node.scrollHeight,
          });
          const pngResp = await fetch(dataUrl);
          const pngBlob = await pngResp.blob();
          if (typeof ClipboardItem !== "undefined") {
            await navigator.clipboard.write([
              new ClipboardItem({
                "image/png": pngBlob,
                "text/plain": new Blob([text], { type: "text/plain" }),
              }),
            ]);
            toast.success("Imagen y texto copiados");
          } else {
            await navigator.clipboard.writeText(text);
            toast.success("Texto copiado al portapapeles");
          }
        } catch {
          toast.error("No se pudo copiar");
        } finally {
          setRenderForCopy(false);
          setCopying(false);
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [renderForCopy, quote]);

  return { copy, copying, renderForCopy, exportRef, logoBase64 };
}

// ──────────────────────────────────────────────────────────────────────────────

export function QuoteAccordionItem({
  quote,
  currentUserId,
  currentUserRole,
  onReport,
  onHide,
  onInvalidate,
  onDelete,
}: {
  quote: QuoteWithLinks;
  currentUserId?: string;
  currentUserRole?: string;
  onReport?: (quoteId: string, reason: string | null) => ActionResult;
  onHide?: (quoteId: string) => ActionResult;
  onInvalidate?: (quoteId: string) => ActionResult;
  onDelete?: (quoteId: string) => ActionResult;
}) {
  const [open, setOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSaving, setReportSaving] = useState(false);
  const [confirming, setConfirming] = useState<"hide" | "invalidate" | "delete" | null>(null);
  const [actionSaving, setActionSaving] = useState(false);

  const exportData: QuoteExportData = buildExportData(quote);
  const { copy: copyVehicle, copying, renderForCopy, exportRef, logoBase64 } = useCopyVehicle(quote);

  const isAdminOrOwner = currentUserRole === "owner" || currentUserRole === "admin";
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner;

  const ACTION_SUCCESS: Record<string, string> = {
    hide: "Cotización ocultada",
    invalidate: "Cotización invalidada",
    delete: "Cotización eliminada",
  };

  async function handleConfirm() {
    if (!confirming) return;
    setActionSaving(true);
    let res: { ok?: boolean; error?: string } | undefined;
    if (confirming === "hide" && onHide) res = await onHide(quote.id);
    else if (confirming === "invalidate" && onInvalidate) res = await onInvalidate(quote.id);
    else if (confirming === "delete" && onDelete) res = await onDelete(quote.id);
    setActionSaving(false);
    if (res?.error) { toast.error(res.error); return; }
    toast.success(ACTION_SUCCESS[confirming] ?? "Listo");
    setConfirming(null);
  }

  function openConfirm(action: "hide" | "invalidate" | "delete") {
    setConfirming(action);
    setReporting(false);
  }

  async function handleReport() {
    if (!onReport) return;
    setReportSaving(true);
    const res = await onReport(quote.id, reportReason || null);
    setReportSaving(false);
    if (res.error) { toast.error(res.error); return; }
    toast.success("Cotización reportada");
    setReporting(false);
    setReportReason("");
  }

  const snap = quote.constants_snapshot;
  const vehicleTypeLabel = snapStr(snap, "vehicle_type")
    ? VEHICLE_TYPE_LABELS[snapStr(snap, "vehicle_type")!] ?? snapStr(snap, "vehicle_type")
    : undefined;

  const prefillParams = new URLSearchParams({
    auction: String(quote.auction),
    fob_or_msrp: String(quote.fob_or_msrp),
    crane: String(quote.crane),
    transport: String(quote.transport),
    commission: String(quote.commission),
    documentation: String(quote.documentation),
    hybrid_export_cost: String(quote.hybrid_export_cost),
    blue_dollar: String(quote.blue_dollar),
    official_dollar: String(quote.official_dollar),
    fees_percent: String(quote.fees_percent),
    transfer_percent: String(quote.transfer_percent),
  });
  const snapFields: Array<[string, string]> = [
    "gasoline_dp_factor", "flete", "sure_percent",
    "gto_pto", "gto_garage", "utility",
    "ga_percent", "iva_percent", "ice_percent",
    "policy_garage_invoice", "policy_agencia", "policy_gas_and_sao",
    "policy_sales_invoice", "policy_storage",
  ].flatMap(k => {
    const v = snapNum(snap, k);
    return v !== undefined ? [[k, String(v)] as [string, string]] : [];
  });
  for (const [k, v] of snapFields) prefillParams.set(k, v);
  const vt = snapStr(snap, "vehicle_type");
  if (vt) prefillParams.set("vehicle_type", vt);

  if (quote.vehicle) {
    prefillParams.set("vehicle_id", quote.vehicle.id);
    prefillParams.set("vehicle_name", quote.vehicle.name);
    prefillParams.set("vehicle_lot", quote.vehicle.lot);
    if (quote.vehicle.image_url) prefillParams.set("vehicle_image", quote.vehicle.image_url);
  }
  if (quote.lead) {
    prefillParams.set("lead_id", quote.lead.id);
    prefillParams.set("lead_name", quote.lead.full_name);
  }

  const inputRows: [string, string][] = [
    ["Subasta", fmtUsd(quote.auction)],
    ["FOB / MSRP", fmtUsd(quote.fob_or_msrp)],
    ["Grúa", fmtUsd(quote.crane)],
    ["Transporte USA", fmtUsd(quote.transport)],
    ["Comisión", fmtUsd(quote.commission)],
    ["Documentación", fmtUsd(quote.documentation)],
    ...(quote.hybrid_export_cost > 0
      ? [["Exportación híbrido", fmtUsd(quote.hybrid_export_cost)] as [string, string]]
      : []),
  ];

  const computedRows: { label: string; value: string; separator?: boolean }[] = [
    { label: "Fees subasta", value: fmtUsd(quote.computed_fees) },
    { label: "Transferencia/título", value: fmtUsd(quote.computed_transfer_usa) },
    { label: "CIF (base imponible)", value: fmtUsd(quote.computed_cif), separator: true },
    { label: "GA arancelario", value: fmtUsd(quote.computed_tax_ga) },
    { label: "ICE", value: fmtUsd(quote.computed_tax_ice) },
    { label: "IVA importación", value: fmtUsd(quote.computed_tax_iva) },
    { label: "Impuestos total", value: fmtUsd(quote.computed_tax_total), separator: true },
    { label: "Despacho / póliza", value: fmtUsd(quote.computed_policy) },
  ];

  const isFinal = quote.kind === "final";
  const hasInvoice = isFinal && (
    quote.invoice_number || quote.invoice_date ||
    quote.invoice_amount_usd != null || quote.invoice_url
  );

  return (
    <>
      <div className="card overflow-hidden">
        {/* ── Header ── */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-(--color-surface-2)"
        >
          {/* Vehicle thumbnail */}
          {quote.vehicle?.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={quote.vehicle.image_url}
              alt=""
              className="h-10 w-14 shrink-0 rounded object-cover"
            />
          ) : (
            <div className="flex h-10 w-14 shrink-0 items-center justify-center rounded bg-(--color-surface-2)">
              <Car size={16} className="text-(--color-ink-faint)" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {quote.vehicle ? (
                <span className="truncate font-semibold leading-snug">{quote.vehicle.name}</span>
              ) : (
                <span className="text-sm text-(--color-ink-faint) italic">Sin vehículo</span>
              )}
              {quote.vehicle?.year && (
                <span className="badge shrink-0">{quote.vehicle.year}</span>
              )}
              {vehicleTypeLabel && (
                <span className="badge badge-copper shrink-0 text-[11px]">{vehicleTypeLabel}</span>
              )}
              <span className={`${STATUS_CLASS[quote.status] ?? "badge"} shrink-0 text-[11px]`}>
                {STATUS_LABEL[quote.status] ?? quote.status}
              </span>
              {quote.kind === "final" && (
                <span className="badge badge-pine shrink-0 text-[11px]">
                  {KIND_LABEL[quote.kind]}
                </span>
              )}
              {quote.lead && (
                <div className="flex items-center gap-1 text-sm text-(--color-ink-soft)">
                  <User2 size={13} className="shrink-0" />
                  <span className="truncate">{quote.lead.full_name}</span>
                </div>
              )}
            </div>
            <p className="mt-0.5 text-xs text-(--color-ink-faint)">
              {relativeTime(quote.created_at)}
            </p>
          </div>

          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">
              {fmtUsd(quote.computed_total_usd)}
            </p>
            <p className="text-xs text-(--color-ink-soft) tabular-nums">
              {fmtBob(quote.computed_total_bob)}
            </p>
          </div>

          <div className="shrink-0 text-(--color-ink-faint)">
            {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </div>
        </button>

        {/* ── Body ── */}
        {open && (
          <div className="space-y-4 border-t border-(--color-line) p-4">
            <div className="grid gap-6 sm:grid-cols-2">
              {/* Inputs */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Datos ingresados
                </h3>
                <dl className="space-y-1.5">
                  {inputRows.map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-baseline justify-between gap-4 text-sm"
                    >
                      <dt className="text-(--color-ink-soft)">{label}</dt>
                      <dd className="tabular-nums font-medium">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-3 flex gap-4 text-xs text-(--color-ink-faint)">
                  <span>Oficial: {quote.official_dollar} BOB/USD</span>
                  <span>Paralelo: {quote.blue_dollar} BOB/USD</span>
                </div>
              </div>

              {/* Computed */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Costos calculados
                </h3>
                <dl className="space-y-1.5">
                  {computedRows.map((r) => (
                    <div
                      key={r.label}
                      className={`flex items-baseline justify-between gap-4 text-sm ${
                        r.separator ? "border-t border-(--color-line) pt-1.5 font-medium" : ""
                      }`}
                    >
                      <dt className="text-(--color-ink-soft)">{r.label}</dt>
                      <dd className="tabular-nums">{r.value}</dd>
                    </div>
                  ))}
                </dl>

                {/* Total block */}
                <div className="mt-3 rounded-xl bg-(--color-ink) p-4 text-(--color-paper)">
                  <p className="text-xs opacity-60">Costo total estimado</p>
                  <p className="mt-0.5 text-2xl font-bold tabular-nums">
                    {fmtUsd(quote.computed_total_usd)}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <p className="opacity-60">En Bs (oficial)</p>
                      <p className="font-semibold tabular-nums">
                        {fmtBob(quote.computed_total_bob)}
                      </p>
                    </div>
                    <div>
                      <p className="opacity-60">USD paralelo</p>
                      <p className="font-semibold tabular-nums">
                        {fmtUsd(quote.computed_total_usd_blue)}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Invoice data — visible when kind = final */}
            {isFinal && (
              <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Invoice
                </h3>
                {hasInvoice ? (
                  <dl className="grid gap-1.5 sm:grid-cols-2 text-sm">
                    {quote.invoice_number && (
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-(--color-ink-soft)">N° Invoice</dt>
                        <dd className="font-medium">{quote.invoice_number}</dd>
                      </div>
                    )}
                    {quote.invoice_date && (
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-(--color-ink-soft)">Fecha</dt>
                        <dd>{quote.invoice_date}</dd>
                      </div>
                    )}
                    {quote.invoice_amount_usd != null && (
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-(--color-ink-soft)">Monto</dt>
                        <dd className="tabular-nums font-medium">{fmtUsd(quote.invoice_amount_usd)}</dd>
                      </div>
                    )}
                    {quote.invoice_url && (
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="text-(--color-ink-soft)">Documento</dt>
                        <dd>
                          <a
                            href={quote.invoice_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-1 text-(--color-copper) hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <FileText size={12} /> Ver invoice
                          </a>
                        </dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="text-sm text-(--color-ink-faint) italic">Sin datos de invoice.</p>
                )}
              </div>
            )}

            {/* Creator / lot */}
            {(quote.creator || quote.vehicle?.lot) && (
              <p className="text-xs text-(--color-ink-faint)">
                {quote.creator?.full_name && (
                  <>
                    Por {quote.creator.full_name}
                    {quote.creator.handle ? ` · @${quote.creator.handle}` : ""}
                  </>
                )}
                {quote.vehicle?.lot && <> · Lote {quote.vehicle.lot}</>}
              </p>
            )}

            {/* reference_url */}
            {quote.reference_url && (
              <a
                href={quote.reference_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink size={12} /> Ver referencia
              </a>
            )}

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2 border-t border-(--color-line) pt-3">
              <Link
                href={`/cotizaciones/nuevo?${prefillParams.toString()}`}
                className="btn btn-copper btn-sm"
              >
                <Copy size={13} /> Cotizar de nuevo
              </Link>
              <QuoteDownloadButton data={exportData} />
              {/* Copy export card image + vehicle info to clipboard */}
              {quote.vehicle && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); copyVehicle(); }}
                  disabled={copying}
                  className="btn btn-ghost btn-sm"
                  title="Copiar tarjeta de cotización"
                >
                  {copying ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Clipboard size={13} />
                  )}
                </button>
              )}
              {onReport && quote.status === "active" && currentUserId !== quote.created_by && (
                <button
                  type="button"
                  onClick={() => { setReporting(true); setConfirming(null); }}
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                >
                  <Flag size={13} /> Reportar
                </button>
              )}
              {onHide && isAdminOrOwner && quote.status !== "hidden" && (
                <button
                  type="button"
                  onClick={() => openConfirm("hide")}
                  className="btn btn-ghost btn-sm"
                >
                  <EyeOff size={13} /> Ocultar
                </button>
              )}
              {onInvalidate && isAdminOrOwner && quote.status !== "invalid" && (
                <button
                  type="button"
                  onClick={() => openConfirm("invalidate")}
                  className="btn btn-ghost btn-sm"
                >
                  <ShieldX size={13} /> Invalidar
                </button>
              )}
              {onDelete && canDelete && (
                <button
                  type="button"
                  onClick={() => openConfirm("delete")}
                  className="btn btn-ghost btn-sm text-(--color-rust)"
                >
                  <Trash2 size={13} /> Eliminar
                </button>
              )}
            </div>
          </div>
        )}

        {/* Confirm modal */}
        <Modal
          open={!!confirming}
          onClose={() => setConfirming(null)}
          title={
            confirming === "hide" ? "Ocultar cotización" :
            confirming === "invalidate" ? "Invalidar cotización" :
            "Eliminar cotización"
          }
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-sm text-(--color-ink-soft)">
              {confirming === "hide" && "La cotización quedará oculta para los asesores. Podrás reactivarla después."}
              {confirming === "invalidate" && "La cotización se marcará como inválida. Esta acción indica que los datos ya no son correctos."}
              {confirming === "delete" && "Se eliminará permanentemente esta cotización. Esta acción no se puede deshacer."}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={actionSaving}
                className="btn btn-sm"
                style={confirming === "delete" ? { background: "var(--color-rust)", color: "#fff" } : undefined}
              >
                {actionSaving ? <Loader2 size={13} className="inline animate-spin" /> : null}
                {actionSaving ? "…" : "Confirmar"}
              </button>
              <button
                type="button"
                onClick={() => setConfirming(null)}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Modal>

        {/* Report modal */}
        <Modal
          open={reporting}
          onClose={() => { setReporting(false); setReportReason(""); }}
          title="Reportar cotización"
          size="sm"
        >
          <div className="space-y-3">
            <p className="text-sm text-(--color-ink-soft)">
              Indica si esta cotización tiene datos incorrectos o desactualizados.
            </p>
            <input
              type="text"
              className="input text-sm"
              placeholder="Motivo (opcional)"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              autoFocus
            />
            <div className="flex gap-2 border-t border-(--color-line) pt-3">
              <button
                type="button"
                onClick={handleReport}
                disabled={reportSaving}
                className="btn btn-sm"
                style={{ background: "var(--color-rust)", color: "#fff" }}
              >
                {reportSaving ? <Loader2 size={13} className="inline animate-spin" /> : null}
                Confirmar reporte
              </button>
              <button
                type="button"
                onClick={() => { setReporting(false); setReportReason(""); }}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Modal>
      </div>

      {/* Off-screen export card rendered for clipboard capture */}
      {renderForCopy && typeof document !== "undefined" && createPortal(
        <div
          aria-hidden="true"
          style={{ position: "fixed", top: 0, left: -10000, pointerEvents: "none", zIndex: -1 }}
        >
          <div ref={exportRef}>
            <QuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
