"use client";

import { fmtUsd, cn } from "@/lib/utils";
import type { computeQuote } from "@/lib/quote";
import type { VehicleType, WizardDefaults, WizardState } from "./types";
import { XCell } from "./XCell";

const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
  { key: "moto", label: "Moto" },
  { key: "auto", label: "Auto" },
  { key: "usa_chile", label: "Auto USA→Chile" },
  { key: "hybrid", label: "Híbrido / Eléctrico" },
];

export function Step3Type({
  state,
  computed,
  defaults,
  onUpdate,
}: {
  state: WizardState;
  computed: ReturnType<typeof computeQuote>;
  defaults: WizardDefaults;
  onUpdate: (u: Partial<WizardState>) => void;
}) {
  const showDoc = state.vehicleType === "auto" || state.vehicleType === "hybrid";
  const showHybrid = state.vehicleType === "hybrid";

  const subtotal =
    state.crane +
    state.transport +
    state.commission +
    (showDoc ? state.documentation : 0) +
    (showHybrid ? state.hybrid_export_cost : 0);

  return (
    <div className="card p-5">
      <h2 className="mb-3 font-semibold">Tipo de vehículo y costos USA</h2>

      {/* Compact type pill selector */}
      <div className="mb-5 flex flex-wrap gap-2">
        {VEHICLE_TYPES.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              const nextHasDoc = key === "auto" || key === "hybrid";
              const nextHasHybrid = key === "hybrid";
              onUpdate({
                vehicleType: key,
                ...(!nextHasDoc ? { documentation: 0 } : {}),
                ...(!nextHasHybrid ? { hybrid_export_cost: 0 } : {}),
              });
            }}
            className={cn(
              "rounded-full border px-3 py-1 text-sm font-medium transition-colors",
              state.vehicleType === key
                ? "border-(--color-copper) bg-(--color-copper) text-white"
                : "border-(--color-line) hover:border-(--color-copper)/60 hover:text-(--color-copper)",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Cost inputs */}
      <div className="divide-y divide-(--color-line) overflow-hidden rounded border border-(--color-line)">
        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-(--color-surface-2) px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
          <span>Concepto</span>
          <span className="text-right">USD</span>
        </div>

        {(
          [
            { k: "crane" as const, label: "Grúa", show: true },
            { k: "transport" as const, label: "Transporte USA", show: true },
            { k: "commission" as const, label: "Comisión", show: true, def: defaults.commission },
            {
              k: "documentation" as const,
              label: "Documentación de ingreso",
              show: showDoc,
              def: defaults.documentation,
            },
            {
              k: "hybrid_export_cost" as const,
              label: "Costo híbrido / eléctrico",
              show: showHybrid,
              def: defaults.hybrid_export_cost,
            },
          ] as { k: keyof WizardState; label: string; show: boolean; def?: number }[]
        )
          .filter((r) => r.show)
          .map(({ k, label, def }) => (
            <div
              key={k}
              className="grid grid-cols-[1fr_10rem] items-center gap-4 bg-emerald-50 px-3 py-2 dark:bg-emerald-900/20"
            >
              <span className="text-sm">{label}</span>
              <XCell
                value={state[k] as number}
                onChange={(v) => onUpdate({ [k]: v } as Partial<WizardState>)}
                defaultValue={def}
                color="green"
              />
            </div>
          ))}

        <div className="grid grid-cols-[1fr_10rem] items-center gap-4 px-3 py-2 font-medium">
          <span className="text-sm text-(--color-ink-soft)">Subtotal USA</span>
          <span className="text-right font-mono text-sm">{fmtUsd(subtotal)}</span>
        </div>
      </div>

      {!state.vehicleType && (
        <p className="mt-3 text-center text-sm text-(--color-ink-faint)">
          Selecciona el tipo de vehículo para ver sus inputs.
        </p>
      )}
    </div>
  );
}
