"use client";

import { Modal } from "@/components/modal";

type VehicleTaxRow = { label: string; ga: number; iva: number; ice: number | null };

const VEHICLE_TAX_ROWS: VehicleTaxRow[] = [
  { label: "Gasolina o híbrido no enchufable", ga: 0.10, iva: 0.1494, ice: null },
  { label: "Híbrido enchufable",               ga: 0,    iva: 0.1494, ice: null },
  { label: "100% eléctrico",                   ga: 0,    iva: 0.1494, ice: 0   },
];

const ICE_ROWS: { yearOffset: number; displacement: string; ice: number }[] = [
  { yearOffset: -1, displacement: "0 – 3.000 cc",     ice: 0.15 },
  { yearOffset: -1, displacement: "3.001 cc a más",    ice: 0.20 },
  { yearOffset:  0, displacement: "0 – 2.000 cc",      ice: 0.05 },
  { yearOffset:  0, displacement: "2.001 – 3.000 cc",  ice: 0.10 },
  { yearOffset:  0, displacement: "3.000 cc a más",    ice: 0.15 },
];

function pct(n: number): string {
  return `${parseFloat((n * 100).toFixed(2))}%`.replace(".", ",");
}

const cellBtn =
  "rounded px-1.5 py-0.5 font-mono text-xs font-semibold transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)";

const thCls =
  "px-3 py-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)";

export function TaxModal({
  open,
  onClose,
  onSelectGa,
  onSelectIva,
  onSelectIce,
}: {
  open: boolean;
  onClose: () => void;
  onSelectGa: (v: number) => void;
  onSelectIva: (v: number) => void;
  onSelectIce: (v: number) => void;
}) {
  const currentYear = new Date().getFullYear();

  function pick(fn: (v: number) => void, v: number) {
    fn(v);
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title="Referencia de impuestos" size="md">
      <div className="space-y-5">
        {/* Tabla 1 — resumen por tipo de vehículo */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            Impuestos por tipo de vehículo
          </p>
          <div className="overflow-hidden rounded-lg border border-(--color-line)">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                  <th className={`${thCls} text-left`}>Tipo de vehículo</th>
                  <th className={`${thCls} text-center`}>GA (10%)</th>
                  <th className={`${thCls} text-center`}>IVA (14,94%)</th>
                  <th className={`${thCls} text-center`}>ICE</th>
                </tr>
              </thead>
              <tbody>
                {VEHICLE_TAX_ROWS.map(({ label, ga, iva, ice }, i) => (
                  <tr
                    key={label}
                    className={i > 0 ? "border-t border-(--color-line)" : ""}
                  >
                    <td className="px-3 py-2.5 text-xs">{label}</td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => pick(onSelectGa, ga)}
                        className={cellBtn}
                      >
                        {pct(ga)}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => pick(onSelectIva, iva)}
                        className={cellBtn}
                      >
                        {pct(iva)}
                      </button>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      {ice !== null ? (
                        <button
                          type="button"
                          onClick={() => pick(onSelectIce, ice)}
                          className={cellBtn}
                        >
                          {pct(ice)}
                        </button>
                      ) : (
                        <span className="text-xs italic text-(--color-ink-faint)">
                          variable
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tabla 2 — ICE por año y cilindrada */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
            ICE según año y cilindrada
          </p>
          <div className="overflow-hidden rounded-lg border border-(--color-line)">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-(--color-line) bg-(--color-surface-2)">
                  <th className={`${thCls} text-left`}>Año</th>
                  <th className={`${thCls} text-left`}>Cilindrada (cc)</th>
                  <th className={`${thCls} text-right`}>ICE</th>
                </tr>
              </thead>
              <tbody>
                {ICE_ROWS.map(({ yearOffset, displacement, ice }, i) => {
                  const year = currentYear + yearOffset;
                  const yearLabel =
                    yearOffset === 0
                      ? `${year} (año actual)`
                      : `${year} (año anterior)`;
                  return (
                    <tr
                      key={`${year}-${displacement}`}
                      onClick={() => pick(onSelectIce, ice)}
                      className={`cursor-pointer transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper) ${
                        i > 0 ? "border-t border-(--color-line)" : ""
                      }`}
                    >
                      <td className="px-3 py-2.5 text-xs">{yearLabel}</td>
                      <td className="px-3 py-2.5 text-xs">{displacement}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold">
                        {pct(ice)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <p className="text-xs text-(--color-ink-faint)">
          Haz clic en un porcentaje para aplicarlo a la celda correspondiente.
        </p>
      </div>
    </Modal>
  );
}
