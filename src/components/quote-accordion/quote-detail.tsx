import Link from "next/link";
import {
  ChevronDown,
  Copy,
  ExternalLink,
  EyeOff,
  FileText,
  Flag,
  Share2,
  ShieldX,
  Trash2,
} from "lucide-react";
import { fmtUsd } from "@/lib/utils";
import { QuoteDownloadButton } from "@/components/quote-download-button";
import type { QuoteWithLinks } from "@/components/quote-list-item";
import type { QuoteExportData } from "@/components/quote-export-card";
import { STATUS_CLASS, STATUS_LABEL, KIND_LABEL } from "./constants";
import { QuoteBreakdown } from "./QuoteBreakdown";
import { Avatar } from "./parts";
import type { ActionResult } from "./types";

function QuoteDetail({
  quote,
  isChina,
  localStatus,
  shareTitle,
  vehicleTypeLabel,
  techRows,
  assumptionEntries,
  isFinal,
  hasInvoice,
  prefillHref,
  exportData,
  currentUserId,
  isAdminOrOwner,
  canDelete,
  onReport,
  onHide,
  onInvalidate,
  onDelete,
  onShareClick,
  onReportClick,
  onConfirmAction,
}: {
  quote: QuoteWithLinks;
  isChina: boolean;
  localStatus: string;
  shareTitle: string;
  vehicleTypeLabel?: string;
  techRows: Array<[string, string]>;
  assumptionEntries: Array<[string, unknown]>;
  isFinal: boolean;
  hasInvoice: boolean;
  prefillHref: string;
  exportData: QuoteExportData;
  currentUserId?: string;
  isAdminOrOwner: boolean;
  canDelete: boolean;
  onReport?: (quoteId: string, reason: string | null) => ActionResult;
  onHide?: (quoteId: string) => ActionResult;
  onInvalidate?: (quoteId: string) => ActionResult;
  onDelete?: (quoteId: string) => ActionResult;
  onShareClick: () => void;
  onReportClick: () => void;
  onConfirmAction: (action: "hide" | "invalidate" | "delete") => void;
}) {
  const v = quote.vehicle;

  return (
    <div className="space-y-5">
      {/* Previsualización de la imagen del vehículo */}
      {/* {v?.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={v.image_url}
          alt={shareTitle}
          className="aspect-video w-full rounded-lg border border-(--color-line) object-cover"
        />
      ) : (
        <div className="flex aspect-video w-full items-center justify-center rounded-lg border border-dashed border-(--color-line) text-sm text-(--color-ink-faint)">
          Sin vehículo vinculado
        </div>
      )} */}

      {/* Header: título + badges + lote · fecha subasta */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-semibold">{shareTitle}</h3>
          <span
            className={`badge text-[11px] ${isChina ? "badge-pine" : "badge-copper"}`}
          >
            {isChina ? "China" : "USA"}
          </span>
          <span
            className={`${STATUS_CLASS[localStatus] ?? "badge"} text-[11px]`}
          >
            {STATUS_LABEL[localStatus] ?? localStatus}
          </span>
          <span className="badge text-[11px]">
            {KIND_LABEL[quote.kind] ?? quote.kind}
          </span>
          {vehicleTypeLabel && !isChina && (
            <span className="badge badge-copper text-[11px]">
              {vehicleTypeLabel}
            </span>
          )}
        </div>
        {(v?.lot || v?.auction_date) && (
          <p className="text-xs text-(--color-ink-faint)">
            {[
              v?.lot ? `Lote ${v.lot}` : null,
              v?.auction_date ? `Subasta ${v.auction_date}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>

      {/* 2-column grid (1 col on mobile) */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* ── Left column: total + grouped breakdown ── */}
        <QuoteBreakdown quote={quote} isChina={isChina} />

        {/* ── Right column: details, people, invoice, assumptions ── */}
        <div className="space-y-4">
          {techRows.length > 0 && (
            <dl className="grid gap-1.5 text-sm sm:grid-cols-2">
              {techRows.map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-3"
                >
                  <dt className="text-(--color-ink-soft)">{label}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          )}

          {/* People */}
          <div className="space-y-2">
            {quote.creator?.full_name && (
              <div className="flex items-center gap-2">
                <Avatar name={quote.creator.full_name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {quote.creator.full_name}
                  </p>
                  <p className="text-[11px] text-(--color-ink-faint)">
                    Asesor
                    {quote.creator.handle ? ` · @${quote.creator.handle}` : ""}
                  </p>
                </div>
              </div>
            )}
            {quote.lead && (
              <div className="flex items-center gap-2">
                <Avatar name={quote.lead.full_name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">
                    {quote.lead.full_name}
                  </p>
                  <p className="text-[11px] text-(--color-ink-faint)">
                    Cliente
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* reference_url */}
          {quote.reference_url && (
            <a
              href={quote.reference_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-(--color-copper) hover:underline"
            >
              <ExternalLink size={12} /> Ver referencia
            </a>
          )}

          {/* Invoice (kind = final) */}
          {isFinal && (
            <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                Invoice
              </h3>
              {hasInvoice ? (
                <dl className="grid gap-1.5 text-sm sm:grid-cols-2">
                  {quote.invoice_number && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-(--color-ink-soft)">N° Invoice</dt>
                      <dd className="font-medium">{quote.invoice_number}</dd>
                    </div>
                  )}
                  {quote.invoice_date && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-(--color-ink-soft)">Fecha</dt>
                      <dd>{quote.invoice_date}</dd>
                    </div>
                  )}
                  {quote.invoice_amount_usd != null && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-(--color-ink-soft)">Monto</dt>
                      <dd className="font-medium tabular-nums">
                        {fmtUsd(quote.invoice_amount_usd)}
                      </dd>
                    </div>
                  )}
                  {quote.invoice_url && (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-(--color-ink-soft)">Documento</dt>
                      <dd>
                        <a
                          href={quote.invoice_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-(--color-copper) hover:underline"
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

          {/* Assumptions */}
          {assumptionEntries.length > 0 && (
            <details className="rounded-lg border border-(--color-line) bg-(--color-surface-2)">
              <summary className="flex cursor-pointer select-none items-center gap-1.5 px-3 py-2 text-sm font-medium">
                <ChevronDown size={14} className="text-(--color-ink-faint)" />
                Ver supuestos del cálculo
              </summary>
              <dl className="grid gap-1 px-3 pb-3 text-xs sm:grid-cols-2">
                {assumptionEntries.map(([k, val]) => (
                  <div
                    key={k}
                    className="flex items-baseline justify-between gap-2"
                  >
                    <dt className="truncate text-(--color-ink-faint)">{k}</dt>
                    <dd className="font-medium tabular-nums">{String(val)}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>

      {/* Action bar */}
      <div className="sticky -bottom-4 -mx-4 -mb-4 flex items-center border-t border-(--color-line) bg-(--color-paper) px-4 py-3">
        {/* Primary actions */}
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onShareClick}
            className="btn btn-primary btn-md"
          >
            <Share2 size={15} />
            Compartir
          </button>

          <Link href={prefillHref} className="btn btn-secondary btn-md">
            <Copy size={15} />
            Cotizar de nuevo
          </Link>

          <QuoteDownloadButton data={exportData} />
        </div>

        {/* Admin actions */}
        <div className="ml-4 flex items-center gap-1 border-l border-(--color-line) pl-3">
          {onReport &&
            localStatus === "active" &&
            currentUserId !== quote.created_by && (
              <button
                type="button"
                title="Reportar"
                aria-label="Reportar"
                onClick={onReportClick}
                className="btn btn-icon btn-icon-danger"
              >
                <Flag size={15} />
              </button>
            )}

          {onHide && isAdminOrOwner && localStatus !== "hidden" && (
            <button
              type="button"
              title="Ocultar"
              aria-label="Ocultar"
              onClick={() => onConfirmAction("hide")}
              className="btn btn-icon"
            >
              <EyeOff size={15} />
            </button>
          )}

          {onInvalidate && isAdminOrOwner && localStatus !== "invalid" && (
            <button
              type="button"
              title="Invalidar"
              aria-label="Invalidar"
              onClick={() => onConfirmAction("invalidate")}
              className="btn btn-icon"
            >
              <ShieldX size={15} />
            </button>
          )}

          {onDelete && canDelete && (
            <button
              type="button"
              title="Eliminar"
              aria-label="Eliminar"
              onClick={() => onConfirmAction("delete")}
              className="btn btn-icon btn-icon-danger"
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default QuoteDetail;
