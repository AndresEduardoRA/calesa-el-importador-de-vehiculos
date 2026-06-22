"use client";

import { useState } from "react";
import Link from "next/link";
import { Car, Gavel, Clock, ExternalLink, FileText, Phone, MessageSquare, Mail, Users, MapPin } from "lucide-react";
import { StatePill } from "@/components/ui";
import { Drawer } from "@/components/drawer";
import { VehicleQuoteButton, type VehicleQuoteSummary } from "@/components/vehicle-quote-button";
import { fmtUsd, fmtDateTime, relativeTime, followUpTypeLabel } from "@/lib/utils";
import type { Vehicle } from "@/types/database";

export type VehicleFollowUpPreview = {
  id: string;
  vehicle_id: string;
  type: string;
  summary: string;
  happened_at: string;
};

type VehicleState = {
  id: string;
  name: string;
  color: string;
  is_initial: boolean;
  allowed_roles: string[];
};

type ResSummary = { pending: number; has_confirmed: boolean };

const FOLLOW_UP_ICON: Record<string, React.ReactNode> = {
  call: <Phone size={13} />,
  whatsapp: <MessageSquare size={13} />,
  email: <Mail size={13} />,
  meeting: <Users size={13} />,
  visit: <MapPin size={13} />,
  note: <FileText size={13} />,
  other: <Clock size={13} />,
};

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

export function VehiclesListClient({
  list,
  stateMap,
  resSummary,
  quotesByVehicle,
  vFollowUpsByVehicle,
}: {
  list: Vehicle[];
  stateMap: Map<string, VehicleState>;
  resSummary: Map<string, ResSummary>;
  quotesByVehicle: Map<string, VehicleQuoteSummary[]>;
  vFollowUpsByVehicle: Map<string, VehicleFollowUpPreview[]>;
}) {
  const [selected, setSelected] = useState<Vehicle | null>(null);

  const selQuotes = selected ? (quotesByVehicle.get(selected.id) ?? []) : [];
  const selFollowUps = selected
    ? (vFollowUpsByVehicle.get(selected.id) ?? [])
    : [];

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((v) => {
          const st = v.current_state_id ? stateMap.get(v.current_state_id) : null;
          const auctionLive =
            v.auction_end_at && new Date(v.auction_end_at) > new Date();
          const res = resSummary.get(v.id);
          const latestQuote = quotesByVehicle.get(v.id)?.[0];

          return (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelected(v)}
              className="group text-left"
            >
              <div className="card overflow-hidden transition-all group-hover:border-(--color-line-strong) group-hover:shadow-md">
                <div className="relative aspect-[16/10] bg-(--color-surface-2)">
                  {v.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={v.image_url}
                      alt={v.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-(--color-ink-faint)">
                      <Car size={36} />
                    </div>
                  )}
                  {auctionLive && (
                    <span className="absolute left-2 top-2 flex items-center gap-1 rounded bg-(--color-rust) px-2 py-0.5 text-[0.65rem] font-semibold text-white">
                      <Gavel size={11} /> En subasta
                    </span>
                  )}
                  <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-[0.65rem] font-medium text-white">
                    Lote {v.lot}
                  </span>
                </div>
                <div className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold leading-tight">{v.name}</h3>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {res?.has_confirmed && (
                        <span className="badge badge-pine text-[0.65rem]">
                          reservado
                        </span>
                      )}
                      {!res?.has_confirmed && res && res.pending > 0 && (
                        <span className="badge text-[0.65rem]">
                          {res.pending} reserva{res.pending > 1 ? "s" : ""}{" "}
                          pend.
                        </span>
                      )}
                      <StatePill
                        name={st?.name ?? null}
                        color={st?.color}
                      />
                    </div>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-(--color-ink-faint)">
                    <span>{v.year ?? "—"}</span>
                    {v.color && <span>· {v.color}</span>}
                  </div>
                  <div className="mt-3 flex items-end justify-between">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-(--color-rust)/70">
                        Precio aprox.
                      </span>
                      <span className="tabular text-lg font-semibold leading-none text-(--color-copper)">
                        {fmtUsd(v.price)}
                      </span>
                    </div>
                    {auctionLive && (
                      <span className="flex items-center gap-1 rounded-full bg-(--color-rust)/10 px-2 py-1 text-[0.65rem] font-medium text-(--color-rust)">
                        <Clock size={11} />
                        {fmtDateTime(v.auction_end_at)}
                      </span>
                    )}
                  </div>
                  {latestQuote && (
                    <div onClick={(e) => e.stopPropagation()}>
                      <VehicleQuoteButton quote={latestQuote} />
                    </div>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <Drawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.name ?? "Vehículo"}
        side="right"
        size="md"
      >
        {selected && (
          <div className="space-y-6">
            {/* Vehicle details */}
            <section>
              <p className="kicker mb-3">Detalle del vehículo</p>
              <div className="rounded-lg border border-(--color-line) divide-y divide-(--color-line)">
                {[
                  ["Lote", selected.lot],
                  ["Año", selected.year?.toString() ?? "—"],
                  ["Color", selected.color ?? "—"],
                  ["Precio aprox.", fmtUsd(selected.price)],
                ]
                  .filter(([, v]) => v)
                  .map(([label, value]) => (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <span className="text-xs text-(--color-ink-faint)">{label}</span>
                      <span className="text-sm font-medium">{value}</span>
                    </div>
                  ))}
                {selected.current_state_id &&
                  (() => {
                    const st = stateMap.get(selected.current_state_id!);
                    return st ? (
                      <div className="flex items-center justify-between gap-3 px-3 py-2">
                        <span className="text-xs text-(--color-ink-faint)">Estado</span>
                        <StatePill name={st.name} color={st.color} />
                      </div>
                    ) : null;
                  })()}
                {selected.auction_end_at && (
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="text-xs text-(--color-ink-faint)">Subasta</span>
                    <span className="text-sm font-medium text-(--color-rust)">
                      {fmtDateTime(selected.auction_end_at)}
                    </span>
                  </div>
                )}
              </div>
            </section>

            {/* Quotes */}
            <section>
              <p className="kicker mb-3">Cotizaciones recientes</p>
              {selQuotes.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint) italic">Sin cotizaciones.</p>
              ) : (
                <div className="space-y-2">
                  {selQuotes.map((q) => (
                    <div
                      key={q.id}
                      className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">{q.vehicleName}</p>
                          {q.leadName && (
                            <p className="text-xs text-(--color-ink-faint)">
                              {q.leadName}
                            </p>
                          )}
                        </div>
                        <span className={`${STATUS_CLASS[q.status] ?? "badge"} shrink-0 text-[11px]`}>
                          {STATUS_LABEL[q.status] ?? q.status}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold tabular-nums text-(--color-copper)">
                          {fmtUsd(q.computedTotalUsd)}
                        </span>
                        <span className="text-xs text-(--color-ink-faint)">
                          {relativeTime(q.createdAt)}
                        </span>
                      </div>
                    </div>
                  ))}
                  <Link
                    href={`/cotizaciones?vehicle_id=${selected.id}`}
                    onClick={() => setSelected(null)}
                    className="btn btn-ghost btn-sm w-full justify-center gap-1 text-xs"
                  >
                    <FileText size={12} /> Ver todas las cotizaciones
                  </Link>
                </div>
              )}
            </section>

            {/* Vehicle follow-ups */}
            <section>
              <p className="kicker mb-3">Seguimiento</p>
              {selFollowUps.length === 0 ? (
                <p className="text-sm text-(--color-ink-faint) italic">Sin notas registradas.</p>
              ) : (
                <div className="space-y-2">
                  {selFollowUps.map((fu) => (
                    <div
                      key={fu.id}
                      className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
                    >
                      <div className="flex items-center gap-1.5 text-xs text-(--color-ink-soft)">
                        {FOLLOW_UP_ICON[fu.type] ?? <Clock size={13} />}
                        <span className="font-medium">
                          {followUpTypeLabel[fu.type as keyof typeof followUpTypeLabel] ?? fu.type}
                        </span>
                        <span className="ml-auto text-(--color-ink-faint)">
                          {relativeTime(fu.happened_at)}
                        </span>
                      </div>
                      {fu.summary && (
                        <p className="mt-1.5 text-sm leading-snug">{fu.summary}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Footer */}
            <div className="border-t border-(--color-line) pt-4">
              <Link
                href={`/vehiculos/${selected.id}`}
                onClick={() => setSelected(null)}
                className="btn btn-copper w-full justify-center gap-2"
              >
                <ExternalLink size={14} /> Ver detalles
              </Link>
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}
