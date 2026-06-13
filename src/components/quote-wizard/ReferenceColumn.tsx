import { cn } from "@/lib/utils";
import { XCell } from "./XCell";
import { QuoteTotalCard } from "./QuoteTotalCard";
import { DP_BY_YEAR, DP_BY_YEAR_MOTO } from "./const";
import type { WizardSectionProps } from "./wizard-view-types";

interface ReferenceColumnProps extends WizardSectionProps {
  isUsaChile: boolean;
  onShowFob: () => void;
}

export function ReferenceColumn({
  state,
  update,
  defaults,
  computed,
  isUsaChile,
  onShowFob,
}: ReferenceColumnProps) {
  const dpTable = state.vehicleType === "moto" ? DP_BY_YEAR_MOTO : DP_BY_YEAR;

  return (
    <div className="flex flex-col justify-between gap-6">
      <div className="space-y-3">
        {/* <p className="text-xs font-semibold uppercase tracking-wide text-(--color-ink-soft)">
          Referencia / CIF
        </p> */}

        {/* Tipos de cambio */}
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              {
                k: "official_dollar" as const,
                label: "Dólar oficial (Bs)",
                def: defaults.official_dollar,
              },
              {
                k: "blue_dollar" as const,
                label: "Dólar paralelo (Bs)",
                def: defaults.blue_dollar,
              },
            ] as const
          ).map(({ k, label, def }) => (
            <XCell
              key={k}
              label={label}
              value={state[k]}
              onChange={(v) => update({ [k]: v })}
              defaultValue={def}
              format="raw"
              inputStep={0.01}
              color="yellow"
            />
          ))}
        </div>

        {/* FOB / MSRP */}
        {!isUsaChile && (
          <XCell
            label="VALOR TABLA (FOB o MSRP)"
            value={state.fob_or_msrp}
            onChange={(v) => update({ fob_or_msrp: v })}
            color="yellow"
            onHelp={onShowFob}
          />
        )}

        {/* Factor DP */}
        {!isUsaChile && (
          <div>
            <XCell
              label={
                state.vehicleType === "moto"
                  ? "FACTOR DP GASOLINA MOTO"
                  : "FACTOR DP GASOLINA"
              }
              value={state.gasoline_dp_factor}
              onChange={(v) => update({ gasoline_dp_factor: v })}
              defaultValue={defaults.gasoline_dp_factor}
              format="raw"
              inputStep={0.01}
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {dpTable.map(({ year, factor }) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => update({ gasoline_dp_factor: factor })}
                  className={cn(
                    "rounded border px-2 py-0.5 text-xs transition-colors",
                    state.gasoline_dp_factor === factor
                      ? "border-(--color-copper) bg-(--color-copper)/10 text-(--color-copper)"
                      : "border-(--color-line) hover:border-(--color-copper)/50",
                  )}
                  title={`Factor ${factor}`}
                >
                  {year}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Total — visible aquí solo en desktop */}
      <div className="hidden md:block">
        <QuoteTotalCard computed={computed} />
      </div>
    </div>
  );
}
