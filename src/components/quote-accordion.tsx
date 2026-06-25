"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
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
  Image,
  Loader2,
  Share2,
} from "lucide-react";
import { Modal } from "@/components/modal";
import { fmtUsd, fmtBob, relativeTime } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import { QuoteExportCard } from "@/components/quote-export-card";
import { buildExportData } from "@/components/quote-list-item";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import type { QuoteExportData } from "@/components/quote-export-card";
import { buildChinaExportData } from "@/lib/quote-china";

const VEHICLE_TYPE_LABELS: Record<string, string> = {
  auto: "Auto",
  moto: "Moto",
  hybrid: "Híbrido",
  usa_chile: "USA → Chile",
};

function snapNum(
  snap: Record<string, unknown> | null,
  key: string,
): number | undefined {
  const v = snap?.[key];
  return typeof v === "number" ? v : undefined;
}

function snapStr(
  snap: Record<string, unknown> | null,
  key: string,
): string | undefined {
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

// ── Build rich vehicle text ─────────────────────────────────────────────────

function buildVehicleText(quote: QuoteWithLinks): string {
  const v = quote.vehicle;
  if (!v) return quote.title ?? "Sin vehículo";

  const lines: string[] = [quote.title ?? v.name];

  if (v.source_url) {
    lines.push(`URL Copart: ${v.source_url}`);
  } else if (v.lot) {
    lines.push(`URL Copart: https://www.copart.com/lot/${v.lot}`);
  } else {
    lines.push("URL Copart: Falta poner número de lote del vehículo");
  }
  if (v.lot) lines.push(`Lote: ${v.lot}`);
  if (v.auction_date) lines.push(`Fecha de subasta: ${v.auction_date}`);

  const tech: string[] = [];
  if (v.year) tech.push(`Año: ${v.year}`);
  if (v.color) tech.push(`Color: ${v.color}`);
  if (v.transmission) tech.push(`Transmisión: ${v.transmission}`);
  if (v.mileage != null)
    tech.push(`Odómetro: ${v.mileage.toLocaleString("en-US")} mi`);
  if (v.engine_type) tech.push(`Motor: ${v.engine_type}`);
  // if (v.cylinders) tech.push(`Cilindros: ${v.cylinders}`);
  if (v.drivetrain) tech.push(`Tracción: ${v.drivetrain}`);
  if (v.fuel_type) tech.push(`Combustible: ${v.fuel_type}`);
  // if (v.primary_damage) tech.push(`Daño primario: ${v.primary_damage}`);
  // if (v.secondary_damage) tech.push(`Daño secundario: ${v.secondary_damage}`);
  // if (v.has_key != null) tech.push(`Llave: ${v.has_key ? "Sí" : "No"}`);
  if (v.run_and_drive != null)
    tech.push(`Run and drive: ${v.run_and_drive ? "Sí" : "No"}`);
  if (v.title_code) tech.push(`Título: ${v.title_code}`);

  if (tech.length > 0) lines.push(...tech);
  return lines.join("\n");
}

// ── Unified copy hook ─────────────────────────────────────────────────────────

type CopyMode = "img" | "txt" | "both" | null;

function useCopyVehicle(quote: QuoteWithLinks) {
  const exportRef = useRef<HTMLDivElement>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);
  const [copyMode, setCopyMode] = useState<CopyMode>(null);
  const [copying, setCopying] = useState(false);
  const [renderForCopy, setRenderForCopy] = useState(false);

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

  const copyImg = useCallback(() => {
    if (copying) return;
    setCopying(true);
    setCopyMode("img");
    setRenderForCopy(true);
  }, [copying]);

  const copyTxt = useCallback(async () => {
    if (copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(buildVehicleText(quote));
      toast.success("Texto copiado");
    } catch {
      toast.error("No se pudo copiar el texto");
    } finally {
      setCopying(false);
    }
  }, [copying, quote]);

  useEffect(() => {
    if (!renderForCopy) return;
    let raf1: number, raf2: number;
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(async () => {
        const node = exportRef.current;
        if (!node || node.scrollWidth === 0 || node.scrollHeight === 0) {
          setRenderForCopy(false);
          setCopying(false);
          setCopyMode(null);
          return;
        }
        try {
          const dataUrl = await toPng(node, {
            cacheBust: true,
            pixelRatio: 2,
            width: node.scrollWidth,
            height: node.scrollHeight,
          });
          const pngResp = await fetch(dataUrl);
          const pngBlob = await pngResp.blob();

          if (typeof ClipboardItem === "undefined") {
            toast.error("Tu navegador no soporta copiar imágenes");
            return;
          }

          if (copyMode === "both") {
            const textBlob = new Blob([buildVehicleText(quote)], {
              type: "text/plain",
            });
            try {
              await navigator.clipboard.write([
                new ClipboardItem({
                  "image/png": pngBlob,
                  "text/plain": textBlob,
                }),
              ]);
            } catch {
              // Fallback: write only image if multi-type fails
              await navigator.clipboard.write([
                new ClipboardItem({ "image/png": pngBlob }),
              ]);
            }
            toast.success(
              "Imagen y texto copiados — pega la imagen primero, luego el texto",
            );
          } else {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": pngBlob }),
            ]);
            toast.success("Imagen copiada");
          }
        } catch {
          toast.error("No se pudo copiar");
        } finally {
          setRenderForCopy(false);
          setCopying(false);
          setCopyMode(null);
        }
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renderForCopy, copyMode]);

  return {
    exportRef,
    logoBase64,
    copying,
    renderForCopy,
    copyImg,
    copyTxt,
  };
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
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reportSaving, setReportSaving] = useState(false);
  const [confirming, setConfirming] = useState<
    "hide" | "invalidate" | "delete" | null
  >(null);
  const [actionSaving, setActionSaving] = useState(false);
  // Optimistic local state
  const [localStatus, setLocalStatus] = useState(quote.status);
  const [isDeleted, setIsDeleted] = useState(false);

  const isChina = quote.import_source === "china";
  const exportData: QuoteExportData = isChina
    ? buildChinaExportData({
        quoteId: quote.id,
        date: new Date(quote.created_at).toLocaleDateString("es-BO", {
          weekday: "long",
          year: "numeric",
          month: "long",
          day: "numeric",
        }),
        title: (quote.title ?? quote.vehicle?.name ?? "‎").toUpperCase(),
        asesor: quote.creator?.full_name ?? quote.creator?.handle ?? "—",
        snapshot: quote.china_snapshot,
      })
    : buildExportData(quote);
  const { exportRef, logoBase64, copying, renderForCopy, copyImg, copyTxt } =
    useCopyVehicle(quote);

  if (isDeleted) return null;

  const isAdminOrOwner =
    currentUserRole === "owner" || currentUserRole === "admin";
  const canDelete = currentUserId === quote.created_by || isAdminOrOwner;

  const vehicleText = buildVehicleText(quote);

  const ACTION_SUCCESS: Record<string, string> = {
    hide: "Cotización ocultada",
    invalidate: "Cotización invalidada",
    delete: "Cotización eliminada",
  };

  async function handleConfirm() {
    if (!confirming) return;
    const action = confirming;
    const prevStatus = localStatus;

    // Optimistic update — close modal and reflect change immediately
    if (action === "hide") setLocalStatus("hidden");
    else if (action === "invalidate") setLocalStatus("invalid");
    else if (action === "delete") setIsDeleted(true);
    setConfirming(null);
    setActionSaving(true);

    let res: { ok?: boolean; error?: string } | undefined;
    if (action === "hide" && onHide) res = await onHide(quote.id);
    else if (action === "invalidate" && onInvalidate)
      res = await onInvalidate(quote.id);
    else if (action === "delete" && onDelete) res = await onDelete(quote.id);

    setActionSaving(false);
    if (res?.error) {
      // Revert on failure
      if (action === "delete") setIsDeleted(false);
      else setLocalStatus(prevStatus);
      toast.error(res.error);
      return;
    }
    toast.success(ACTION_SUCCESS[action] ?? "Listo");
    router.refresh();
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
    if (res.error) {
      toast.error(res.error);
      return;
    }
    setLocalStatus("reported");
    toast.success("Cotización reportada");
    setReporting(false);
    setReportReason("");
    router.refresh();
  }

  const snap = quote.constants_snapshot;
  const vehicleTypeLabel = snapStr(snap, "vehicle_type")
    ? (VEHICLE_TYPE_LABELS[snapStr(snap, "vehicle_type")!] ??
      snapStr(snap, "vehicle_type"))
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
    "gasoline_dp_factor",
    "flete",
    "sure_percent",
    "gto_pto",
    "gto_garage",
    "utility",
    "ga_percent",
    "iva_percent",
    "ice_percent",
    "policy_garage_invoice",
    "policy_agencia",
    "policy_gas_and_sao",
    "policy_sales_invoice",
    "policy_storage",
  ].flatMap((k) => {
    const v = snapNum(snap, k);
    return v !== undefined ? [[k, String(v)] as [string, string]] : [];
  });
  for (const [k, v] of snapFields) prefillParams.set(k, v);
  const vt = snapStr(snap, "vehicle_type");
  if (vt) prefillParams.set("vehicle_type", vt);

  const titleForPrefill = quote.title ?? quote.vehicle?.name;
  if (titleForPrefill) prefillParams.set("title", titleForPrefill);

  if (quote.vehicle) {
    prefillParams.set("vehicle_id", quote.vehicle.id);
    prefillParams.set("vehicle_name", quote.vehicle.name);
    prefillParams.set("vehicle_lot", quote.vehicle.lot);
    if (quote.vehicle.image_url)
      prefillParams.set("vehicle_image", quote.vehicle.image_url);
  }
  if (quote.lead) {
    prefillParams.set("lead_id", quote.lead.id);
    prefillParams.set("lead_name", quote.lead.full_name);
  }

  // China usa parámetros propios derivados del snapshot.
  const chinaParams = new URLSearchParams({ source: "china" });
  if (isChina) {
    const cs = quote.china_snapshot;
    const setNum = (param: string, key: string) => {
      const v = snapNum(cs, key);
      if (v !== undefined) chinaParams.set(param, String(v));
    };
    setNum("purchase_china", "purchase_china");
    setNum("transport", "transport");
    setNum("blue_dollar", "tc_paralelo");
    setNum("official_dollar", "tc_oficial");
    if (titleForPrefill) chinaParams.set("title", titleForPrefill);
    if (quote.catalog_vehicle_id)
      chinaParams.set("catalog_vehicle_id", quote.catalog_vehicle_id);
    if (quote.lead) {
      chinaParams.set("lead_id", quote.lead.id);
      chinaParams.set("lead_name", quote.lead.full_name);
    }
  }
  const prefillHref = `/cotizaciones/nuevo?${(isChina ? chinaParams : prefillParams).toString()}`;

  const isFinal = quote.kind === "final";
  const hasInvoice =
    isFinal &&
    (quote.invoice_number ||
      quote.invoice_date ||
      quote.invoice_amount_usd != null ||
      quote.invoice_url);

  return (
    <>
      <div className="card overflow-hidden">
        {/* ── Header ── */}
        <div className="flex w-full items-center gap-3 p-4 transition-colors hover:bg-(--color-surface-2)">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
            aria-expanded={open}
          >
            {/* Vehicle thumbnail */}
            {quote.vehicle?.image_url ? (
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
                {(quote.title ?? quote.vehicle?.name) ? (
                  <span className="truncate font-semibold leading-snug">
                    {quote.title ?? quote.vehicle!.name}
                  </span>
                ) : (
                  <span className="text-sm text-(--color-ink-faint) italic">
                    Sin título
                  </span>
                )}
                {quote.vehicle?.year && (
                  <span className="badge shrink-0">{quote.vehicle.year}</span>
                )}
                <span
                  className={`badge shrink-0 text-[11px] ${
                    isChina ? "badge-pine" : "badge-copper"
                  }`}
                >
                  {isChina ? "China" : "USA"}
                </span>
                {vehicleTypeLabel && !isChina && (
                  <span className="badge badge-copper shrink-0 text-[11px]">
                    {vehicleTypeLabel}
                  </span>
                )}
                <span
                  className={`${STATUS_CLASS[localStatus] ?? "badge"} shrink-0 text-[11px]`}
                >
                  {STATUS_LABEL[localStatus] ?? localStatus}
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

            <div className="shrink-0 text-(--color-ink-faint)">
              {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="btn btn-ghost btn-sm shrink-0"
          >
            <Share2 size={13} /> Compartir
          </button>

          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">
              {fmtUsd(quote.computed_total_usd)}
            </p>
            <p className="text-xs text-(--color-ink-soft) tabular-nums">
              {fmtBob(quote.computed_total_bob)}
            </p>
          </div>
        </div>

        {/* ── Body ── */}
        {open && (
          <div className="space-y-4 border-t border-(--color-line) p-4">
            {/* Export card preview */}
            <div className="overflow-x-auto rounded-lg">
              <QuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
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
                        <dd className="tabular-nums font-medium">
                          {fmtUsd(quote.invoice_amount_usd)}
                        </dd>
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
                  <p className="text-sm text-(--color-ink-faint) italic">
                    Sin datos de invoice.
                  </p>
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
              <Link href={prefillHref} className="btn btn-copper btn-sm">
                <Copy size={13} /> Cotizar de nuevo
              </Link>
              <QuoteDownloadButton data={exportData} />
              {onReport &&
                localStatus === "active" &&
                currentUserId !== quote.created_by && (
                  <button
                    type="button"
                    onClick={() => {
                      setReporting(true);
                      setConfirming(null);
                    }}
                    className="btn btn-ghost btn-sm text-(--color-rust)"
                  >
                    <Flag size={13} /> Reportar
                  </button>
                )}
              {onHide && isAdminOrOwner && localStatus !== "hidden" && (
                <button
                  type="button"
                  onClick={() => openConfirm("hide")}
                  className="btn btn-ghost btn-sm"
                >
                  <EyeOff size={13} /> Ocultar
                </button>
              )}
              {onInvalidate && isAdminOrOwner && localStatus !== "invalid" && (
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

        {/* ── Share modal ── */}
        <Modal
          open={shareOpen}
          onClose={() => setShareOpen(false)}
          title="Compartir cotización"
          size="lg"
          noPadding
        >
          <div className="flex min-h-0 flex-1 flex-col">
            {/* WhatsApp-style chat preview */}
            <div
              className="min-h-0 flex-1 overflow-y-auto"
              style={{ background: "#e5ddd5" }}
            >
              {/* WA header */}
              <div
                className="sticky top-0 z-10 flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-white"
                style={{ background: "#075e54" }}
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/20 text-xs font-bold">
                  W
                </span>
                <span className="truncate">Whatsapp</span>
              </div>

              <div className="flex flex-col items-end gap-3 p-4">
                {/* Image message bubble */}
                <div
                  className="w-full max-w-xl rounded-xl rounded-tr-sm px-3 pb-2 pt-3 shadow-sm"
                  style={{ background: "#dcf8c6" }}
                >
                  <p
                    className="mb-2 text-[10px] font-semibold"
                    style={{ color: "#075e54" }}
                  >
                    Asesor
                  </p>
                  <div className="overflow-x-auto rounded-lg">
                    <QuoteExportCard
                      data={{ ...exportData, logoUrl: logoBase64 }}
                    />
                  </div>
                  <p
                    className="mt-1 text-right text-[10px]"
                    style={{ color: "#888" }}
                  >
                    ✓✓
                  </p>
                </div>

                {/* Text message bubble */}
                <div
                  className="w-full max-w-sm rounded-xl rounded-tr-sm px-3 py-2 shadow-sm"
                  style={{ background: "#dcf8c6" }}
                >
                  <pre
                    className="whitespace-pre-wrap wrap-break-word font-sans text-xs leading-relaxed"
                    style={{ color: "#111" }}
                  >
                    {vehicleText}
                  </pre>
                  <p
                    className="mt-1 text-right text-[10px]"
                    style={{ color: "#888" }}
                  >
                    ✓✓
                  </p>
                </div>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex shrink-0 flex-col gap-2 border-t border-(--color-line) bg-(--color-surface) p-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={copyImg}
                  disabled={copying}
                  className="btn btn-primary btn-sm flex-1"
                >
                  {copying ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Image size={13} />
                  )}
                  Copiar imagen
                </button>
                <button
                  type="button"
                  onClick={copyTxt}
                  disabled={copying}
                  className="btn btn-ghost btn-sm flex-1"
                >
                  {copying ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Clipboard size={13} />
                  )}
                  Copiar texto
                </button>
              </div>
            </div>
          </div>
        </Modal>

        {/* ── Confirm modal ── */}
        <Modal
          open={!!confirming}
          onClose={() => setConfirming(null)}
          title={
            confirming === "hide"
              ? "Ocultar cotización"
              : confirming === "invalidate"
                ? "Invalidar cotización"
                : "Eliminar cotización"
          }
          size="sm"
        >
          <div className="space-y-4">
            <p className="text-sm text-(--color-ink-soft)">
              {confirming === "hide" &&
                "La cotización quedará oculta para los asesores. Podrás reactivarla después."}
              {confirming === "invalidate" &&
                "La cotización se marcará como inválida. Esta acción indica que los datos ya no son correctos."}
              {confirming === "delete" &&
                "Se eliminará permanentemente esta cotización. Esta acción no se puede deshacer."}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConfirm}
                disabled={actionSaving}
                className="btn btn-sm"
                style={
                  confirming === "delete"
                    ? { background: "var(--color-rust)", color: "#fff" }
                    : undefined
                }
              >
                {actionSaving ? (
                  <Loader2 size={13} className="inline animate-spin" />
                ) : null}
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

        {/* ── Report modal ── */}
        <Modal
          open={reporting}
          onClose={() => {
            setReporting(false);
            setReportReason("");
          }}
          title="Reportar cotización"
          size="sm"
        >
          <div className="space-y-3">
            <p className="text-sm text-(--color-ink-soft)">
              Indica si esta cotización tiene datos incorrectos o
              desactualizados.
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
                {reportSaving ? (
                  <Loader2 size={13} className="inline animate-spin" />
                ) : null}
                Confirmar reporte
              </button>
              <button
                type="button"
                onClick={() => {
                  setReporting(false);
                  setReportReason("");
                }}
                className="btn btn-ghost btn-sm"
              >
                Cancelar
              </button>
            </div>
          </div>
        </Modal>
      </div>

      {/* Off-screen export card rendered for clipboard capture */}
      {renderForCopy &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            aria-hidden="true"
            style={{
              position: "fixed",
              top: 0,
              left: -10000,
              pointerEvents: "none",
              zIndex: -1,
            }}
          >
            <div ref={exportRef}>
              <QuoteExportCard data={{ ...exportData, logoUrl: logoBase64 }} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
