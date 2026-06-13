"use client";

import { Modal } from "@/components/modal";
import { fmtUsd } from "@/lib/utils";

const LOCATIONS = ["New York", "Savannah", "Miami", "Houston", "California"];

const ROWS_STANDARD = [
  { category: "Autos", price: 2500 },
  { category: "Vagonetas Medianas", price: 2700 },
  { category: "Vagonetas Grandes", price: 3000 },
  { category: "Camionetas Medianas", price: 3000 },
  { category: "Camionetas Grandes", price: 3200 },
  { category: "Motos", price: 1000 },
  { category: "Cuadratrack", price: 1500 },
  { category: "Terix", price: 2500 },
] as const;

const ROWS_CHILE = [
  { category: "Autos", price: 2200 },
  { category: "Vagonetas Medianas", price: 2400 },
  { category: "Vagonetas Grandes", price: 2500 },
  { category: "Camionetas Medianas", price: 2500 },
  { category: "Camionetas Grandes", price: 2700 },
  { category: "Motos", price: 700 },
  { category: "Cuadratrack", price: 1000 },
  { category: "Terix", price: 2000 },
] as const;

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
  const rows = isChile ? ROWS_CHILE : ROWS_STANDARD;
  const title = isChile
    ? "Precio de transporte hasta Chile"
    : "Precio de transporte";

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-3">
        <div>
          <p className="mb-1.5 text-xs text-(--color-ink-soft)">Aplica desde:</p>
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

        <p className="text-xs text-(--color-ink-faint)">
          Haz clic en una fila para aplicar ese precio.
        </p>

        <div className="overflow-hidden rounded-lg border border-(--color-line)">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Categoría
                </th>
                <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
                  Precio
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ category, price }, i) => (
                <tr
                  key={category}
                  onClick={() => { onSelect(price); onClose(); }}
                  className={`cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper) ${
                    i > 0 ? "border-t border-(--color-line)" : ""
                  }`}
                >
                  <td className="px-3 py-2.5">{category}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold">
                    {fmtUsd(price)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}
