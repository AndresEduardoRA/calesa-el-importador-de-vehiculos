"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { fmtUsd } from "@/lib/utils";

type PriceType = "office" | "client";

type TransportRow = {
  category: string;
  /** PRECIO DE TRANSPORTE */
  officePrice: number;
  /** PARA VENDEDORES */
  clientPrice: number;
};

// Valores China · tramo China–Chile / Chile–Bolivia (Cochabamba).
const ROWS: readonly TransportRow[] = [
  { category: "Autos", officePrice: 5200, clientPrice: 5500 },
  { category: "Vagonetas Medianas", officePrice: 5200, clientPrice: 5500 },
  { category: "Vagonetas Grandes", officePrice: 6700, clientPrice: 7000 },
  { category: "Camionetas", officePrice: 6700, clientPrice: 7000 },
  { category: "Minibús", officePrice: 6700, clientPrice: 7000 },
  {
    category: "Camión de 4 a 6TN con furgón",
    officePrice: 15000,
    clientPrice: 15800,
  },
];

export function ChinaTransportModal({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (price: number) => void;
}) {
  const [priceType, setPriceType] = useState<PriceType>("client");

  const selectedLabel =
    priceType === "office" ? "Precio de transporte" : "Para vendedores";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Precio de transporte (China)"
      size="sm"
    >
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-xs text-(--color-ink-soft)">Origen:</p>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full border border-(--color-line) bg-(--color-surface-2) px-2.5 py-0.5 text-xs text-(--color-ink-soft)">
              China
            </span>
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
          Haz clic en una fila para aplicar el {selectedLabel.toLowerCase()}.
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
              {ROWS.map((row, i) => {
                const price =
                  priceType === "office" ? row.officePrice : row.clientPrice;
                return (
                  <tr
                    key={row.category}
                    onClick={() => {
                      onSelect(price);
                      onClose();
                    }}
                    className={[
                      i > 0 ? "border-t border-(--color-line)" : "",
                      "cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)",
                    ].join(" ")}
                  >
                    <td className="px-3 py-2.5">{row.category}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">
                      {fmtUsd(price)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="text-xs text-(--color-ink-faint)">
          Extra: tramo Cochabamba → Santa Cruz +1800 Bs (no incluido).
        </p>
      </div>
    </Modal>
  );
}
