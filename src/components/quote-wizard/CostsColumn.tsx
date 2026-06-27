import { cn } from "@/lib/utils";
import { XCell } from "./XCell";
import { DP_BY_YEAR, DP_BY_YEAR_MOTO } from "./const";
import type { VehicleType } from "./types";
import type { WizardSectionProps } from "./wizard-view-types";

const VEHICLE_TYPES: { key: VehicleType; label: string }[] = [
  { key: "moto", label: "Moto" },
  { key: "auto", label: "Auto Gasolina" },
  { key: "usa_chile", label: "USA → Chile" },
  { key: "hybrid", label: "Híbrido / Eléctrico" },
];

interface CostsColumnProps extends WizardSectionProps {
  showDoc: boolean;
  showHybrid: boolean;
  showPolicy: boolean;
  onShowTransport: () => void;
}

export function CostsColumn({
  state,
  update,
  defaults,
  computed,
  showDoc,
  showHybrid,
  showPolicy,
  onShowTransport,
}: CostsColumnProps) {
  const fees = computed.computed_fees;
  const transfer = computed.computed_transfer_usa;

  function selectVehicleType(key: VehicleType) {
    const nextHasDoc = key === "auto" || key === "hybrid";
    const nextHasHybrid = key === "hybrid";
    const nextIsMoto = key === "moto";
    const prevIsMoto = state.vehicleType === "moto";

    let nextDpFactor = state.gasoline_dp_factor;
    if (nextIsMoto !== prevIsMoto) {
      const srcTable = prevIsMoto ? DP_BY_YEAR_MOTO : DP_BY_YEAR;
      const dstTable = nextIsMoto ? DP_BY_YEAR_MOTO : DP_BY_YEAR;
      const matched = srcTable.find(
        (e) => e.factor === state.gasoline_dp_factor,
      );
      const year = matched?.year;
      nextDpFactor =
        (year ? dstTable.find((e) => e.year === year)?.factor : undefined) ??
        dstTable[0].factor;
    }

    update({
      vehicleType: key,
      gasoline_dp_factor: nextDpFactor,
      documentation: nextHasDoc ? defaults.documentation : 0,
      hybrid_export_cost: nextHasHybrid ? defaults.hybrid_export_cost : 0,
    });
  }

  return (
    <div className="space-y-3">
      {/* <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
        Remate y costos USA
      </p> */}

      {/* Subasta */}
      <XCell
        label="Remate Aproximado"
        value={state.auction}
        onChange={(v) => update({ auction: v })}
        color="yellow"
      />

      {/* Fees */}
      <XCell
        label="Fees / Tarifa USA"
        value={fees}
        onChange={(v) =>
          update({
            fees_percent:
              state.auction > 0 ? v / state.auction : state.fees_percent,
          })
        }
        defaultValue={state.auction * defaults.fees_percent}
        formulaValue={state.fees_percent}
        onFormulaChange={(v) => update({ fees_percent: v })}
        formulaDefaultValue={defaults.fees_percent}
        formulaHint={`Editar % · ahora: ${(state.fees_percent * 100).toFixed(2)}% de la subasta`}
        formulaFormat="pct"
        color="yellow"
        onRevert={() => update({ fees_percent: defaults.fees_percent })}
        onRevertFormula={() => update({ fees_percent: defaults.fees_percent })}
      />

      {/* Transferencia */}
      <XCell
        label="Transferencia a USA"
        value={transfer}
        onChange={(v) => {
          const base = state.auction + fees;
          update({
            transfer_percent: base > 0 ? v / base : state.transfer_percent,
          });
        }}
        defaultValue={(state.auction + fees) * defaults.transfer_percent}
        formulaValue={state.transfer_percent}
        onFormulaChange={(v) => update({ transfer_percent: v })}
        formulaDefaultValue={defaults.transfer_percent}
        formulaHint={`Editar % · ahora: ${(state.transfer_percent * 100).toFixed(2)}% de (subasta + fees)`}
        formulaFormat="pct"
        color="yellow"
        onRevert={() => update({ transfer_percent: defaults.transfer_percent })}
        onRevertFormula={() =>
          update({ transfer_percent: defaults.transfer_percent })
        }
      />

      {/* Tipo de vehículo */}
      <div>
        {/* <p className="mb-1.5 text-xs font-medium text-(--color-ink-soft)">
          Tipo de vehículo
        </p> */}
        <div className="flex flex-wrap gap-2">
          {VEHICLE_TYPES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => selectVehicleType(key)}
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
      </div>

      {/* Costos específicos del tipo */}
      <div className="grid grid-cols-2 gap-3">
        <XCell
          label="Grúa"
          value={state.crane}
          onChange={(v) => update({ crane: v })}
          color="green"
        />
        <XCell
          label="Transporte"
          value={state.transport}
          onChange={(v) => update({ transport: v })}
          color="green"
          onHelp={onShowTransport}
        />
        <XCell
          label="Comisión"
          value={state.commission}
          onChange={(v) => update({ commission: v })}
          defaultValue={defaults.commission}
          color="green"
        />
        {showDoc && (
          <XCell
            label="Documentacion de ingreso"
            value={state.documentation}
            onChange={(v) => update({ documentation: v })}
            defaultValue={defaults.documentation}
            color="green"
          />
        )}
        {showHybrid && (
          <XCell
            label="Costo Export. Híbrido / Eléctrico"
            value={state.hybrid_export_cost}
            onChange={(v) => update({ hybrid_export_cost: v })}
            defaultValue={defaults.hybrid_export_cost}
            color="green"
          />
        )}
      </div>

      {/* Impuestos + Póliza — editar ajusta fob_or_msrp */}
      {showPolicy && (
        <XCell
          label="Póliza (USD)"
          value={computed.computed_policy + computed.computed_tax_total}
          onChange={(newTotal) => {
            const T =
              state.ga_percent +
              (1 + state.ga_percent) *
                (state.ice_percent + state.iva_percent);
            if (T <= 0 || state.gasoline_dp_factor <= 0) return;
            const targetCif = (newTotal - computed.computed_policy) / T;
            const cifFixed =
              state.flete + state.gto_pto + state.gto_garage + state.utility;
            const newFobMsrp =
              (targetCif - cifFixed) /
              (1 + state.sure_percent) /
              state.gasoline_dp_factor;
            if (newFobMsrp >= 0) update({ fob_or_msrp: newFobMsrp });
          }}
          color="yellow"
        />
      )}
    </div>
  );
}
