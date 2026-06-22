"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { fmtUsd } from "@/lib/utils";

const LOCATIONS = ["New Jersey - NY", "Miami - FL", "Houston - TX"];

type PriceType = "office" | "client";

type TransportRow = {
  category: string;
  officePrice: number | null;
  clientPrice: number | null;
};

const ROWS_CHILE: readonly TransportRow[] = [
  { category: "Autos", officePrice: 2400, clientPrice: 2700 },
  {
    category: "Vagonetas Medianas o Crossover",
    officePrice: 3000,
    clientPrice: 3300,
  },
  { category: "Vagonetas Grandes", officePrice: 3100, clientPrice: 3400 },
  { category: "Camionetas Medianas", officePrice: 3100, clientPrice: 3400 },
  { category: "Camionetas Grandes", officePrice: 3400, clientPrice: 3700 },
  { category: "UTV o Terix", officePrice: 2400, clientPrice: 2700 },
  { category: "ATV o Cuadratrack", officePrice: null, clientPrice: null },
  { category: "Motos", officePrice: null, clientPrice: null },
];

const ROWS_BOLIVIA: readonly TransportRow[] = [
  { category: "Autos", officePrice: 2700, clientPrice: 3000 },
  {
    category: "Vagonetas Medianas o Crossover",
    officePrice: 3300,
    clientPrice: 3600,
  },
  { category: "Vagonetas Grandes", officePrice: 3400, clientPrice: 3700 },
  { category: "Camionetas Medianas", officePrice: 3400, clientPrice: 3700 },
  { category: "Camionetas Grandes", officePrice: 3700, clientPrice: 4000 },
  { category: "UTV o Terix", officePrice: 2700, clientPrice: 3000 },
  { category: "ATV o Cuadratrack", officePrice: null, clientPrice: null },
  { category: "Motos", officePrice: null, clientPrice: null },
];

export function TransportModal({
  open,
  onClose,
  isChile,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  isChile: boolean;
  onSelect: (price: number) => void;
}) {
  const [priceType, setPriceType] = useState<PriceType>("client");

  const rows = isChile ? ROWS_CHILE : ROWS_BOLIVIA;

  const title = isChile
    ? "Precio de transporte hasta Chile"
    : "Precio de transporte hasta Bolivia";

  const selectedLabel =
    priceType === "office" ? "Precio oficina" : "Precio cliente";

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-xs text-(--color-ink-soft)">
            Aplica desde:
          </p>

          <div className="flex flex-wrap gap-1.5">
            {LOCATIONS.map((loc) => (
              <span
                key={loc}
                className="rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-0.5 text-xs text-(--color-ink-soft)"
              >
                {loc}
              </span>
            ))}
          </div>
        </div>

        {/* Selector de tarifa */}
        <div>
          <p className="mb-1.5 text-xs text-(--color-ink-soft)">
            Tipo de tarifa:
          </p>

          <div
            className="inline-flex rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1"
            role="group"
            aria-label="Tipo de tarifa"
          >
            <button
              type="button"
              onClick={() => setPriceType("office")}
              className={[
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                priceType === "office"
                  ? "bg-(--color-copper) text-white shadow-sm"
                  : "text-(--color-ink-soft) hover:text-(--color-ink)",
              ].join(" ")}
            >
              Oficina
            </button>

            <button
              type="button"
              onClick={() => setPriceType("client")}
              className={[
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                priceType === "client"
                  ? "bg-(--color-copper) text-white shadow-sm"
                  : "text-(--color-ink-soft) hover:text-(--color-ink)",
              ].join(" ")}
            >
              Cliente
            </button>
          </div>
        </div>

        <p className="text-xs text-(--color-ink-faint)">
          Haz clic en una fila disponible para aplicar el{" "}
          {selectedLabel.toLowerCase()}.
        </p>

        <div className="overflow-hidden rounded-lg border border-(--color-line)">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Tipo de vehículo
                </th>

                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  {selectedLabel}
                </th>
              </tr>
            </thead>

            <tbody>
              {rows.map((row, i) => {
                const price =
                  priceType === "office" ? row.officePrice : row.clientPrice;

                const available = price !== null;

                return (
                  <tr
                    key={row.category}
                    onClick={() => {
                      if (price === null) return;

                      onSelect(price);
                      onClose();
                    }}
                    className={[
                      i > 0 ? "border-t border-(--color-line)" : "",
                      available
                        ? "cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
                        : "cursor-not-allowed bg-(--color-surface-2)/50 text-(--color-ink-faint)",
                    ].join(" ")}
                  >
                    <td className="px-3 py-2.5">{row.category}</td>

                    <td className="px-3 py-2.5 text-right font-mono font-semibold">
                      {price !== null ? fmtUsd(price) : "X"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
