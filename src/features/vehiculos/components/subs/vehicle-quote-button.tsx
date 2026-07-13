"use client";

import { useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, User } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { fmtUsd, relativeTime } from "@/lib/utils";

const KIND_LABEL: Record<string, string> = {
  auto: "Auto",
  moto: "Moto",
  hybrid: "Híbrido / Eléctrico",
  usa_chile: "USA → Chile",
};

const STATUS_LABEL: Record<string, string> = {
  active: "Activa",
  reported: "Reportada",
  hidden: "Oculta",
  invalid: "Inválida",
};

export type VehicleQuoteSummary = {
  id: string;
  vehicleId: string;
  vehicleName: string;
  vehicleLot: string;
  createdAt: string;
  computedTotalUsd: number | null;
  kind: string;
  status: string;
  creatorName: string | null;
  leadName: string | null;
};

export function VehicleQuoteButton({ quote }: { quote: VehicleQuoteSummary }) {
  const [open, setOpen] = useState(false);

  const openModal = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };

  return (
    <>
      <div
        className="mt-3 flex items-center justify-between gap-2 border-t border-(--color-line) pt-3"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <span className="flex min-w-0 items-center gap-1 text-xs text-(--color-ink-faint)">
          <User size={11} className="shrink-0" />
          <span className="truncate">{quote.creatorName ?? "—"}</span>
        </span>

        {/* No usar <button> aquí: este componente vive dentro de un <button> padre */}
        <span
          role="button"
          tabIndex={0}
          aria-label={`Ver cotización de ${quote.vehicleName}`}
          className="btn btn-ghost btn-sm shrink-0 gap-1 text-xs"
          onClick={openModal}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              openModal(e);
            }
          }}
        >
          <FileText size={12} />
          Ver cotización
        </span>
      </div>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Detalle de cotización"
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <p className="text-xs text-(--color-ink-faint)">
              Lote {quote.vehicleLot}
            </p>
            <p className="font-semibold">{quote.vehicleName}</p>
          </div>

          <div className="divide-y divide-(--color-line) rounded-lg border border-(--color-line)">
            <Row label="Tipo" value={KIND_LABEL[quote.kind] ?? quote.kind} />
            <Row
              label="Estado"
              value={STATUS_LABEL[quote.status] ?? quote.status}
            />
            <Row label="Asesor" value={quote.creatorName ?? "—"} />
            <Row label="Cliente" value={quote.leadName ?? "Sin asignar"} />
            <Row label="Fecha" value={relativeTime(quote.createdAt)} />
            <Row
              label="Total estimado"
              value={fmtUsd(quote.computedTotalUsd)}
              highlight
            />
          </div>

          <Link
            href={`/cotizaciones?vehicle_id=${quote.vehicleId}`}
            className="btn btn-copper flex w-full items-center justify-center gap-2"
            onClick={() => setOpen(false)}
          >
            <ExternalLink size={14} />
            Ver detalle completo
          </Link>
        </div>
      </Modal>
    </>
  );
}

function Row({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2">
      <span className="text-xs text-(--color-ink-faint)">{label}</span>
      <span
        className={
          highlight
            ? "text-sm font-semibold text-(--color-copper)"
            : "text-sm font-medium"
        }
      >
        {value}
      </span>
    </div>
  );
}
