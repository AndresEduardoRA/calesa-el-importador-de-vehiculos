import { cn } from "@/lib/utils";
import { useLive } from "@/features/live/components/live-provider";
import { XCell } from "./XCell";
import { QuoteTotalCard } from "./QuoteTotalCard";
import { DP_BY_YEAR, DP_BY_YEAR_MOTO } from "./const";
import type { WizardSectionProps } from "./wizard-view-types";

interface ReferenceColumnProps extends WizardSectionProps {
  isUsaChile: boolean;
  onShowFob: () => void;
  exchangeMode?: "official" | "blue" | "both";
  showBob?: boolean;
}

export function ReferenceColumn({
  state,
  update,
  defaults,
  computed,
  isUsaChile,
  onShowFob,
  exchangeMode = "both",
  showBob = true,
}: ReferenceColumnProps) {
  const live = useLive();
  const dpTable = state.vehicleType === "moto" ? DP_BY_YEAR_MOTO : DP_BY_YEAR;

  // const showOfficial = exchangeMode === "official" || exchangeMode === "both";
  // const showBlue = exchangeMode === "blue" || exchangeMode === "both";
  // const bothVisible = showOfficial && showBlue;
  const bothVisible = true;

  return (
    <div className="flex flex-col justify-between gap-6">
      <div className="space-y-3">
        {/* Tipos de cambio */}
        <div
          className={`grid gap-3 ${bothVisible ? "grid-cols-2" : "grid-cols-1"}`}
        >
          <XCell
            label={live ? "Dólar oficial" : "Dólar oficial (Bs)"}
            value={state.official_dollar}
            onChange={(v) => update({ official_dollar: v })}
            defaultValue={defaults.official_dollar}
            format="raw"
            inputStep={0.01}
            color="yellow"
          />
          <XCell
            label={live ? "Dólar paralelo" : "Dólar paralelo (Bs)"}
            value={state.blue_dollar}
            onChange={(v) => update({ blue_dollar: v })}
            defaultValue={defaults.blue_dollar}
            format="raw"
            inputStep={0.01}
            color="yellow"
          />
        </div>

        {/* FOB / MSRP */}
        {!isUsaChile && (
          <XCell
            label={live ? "PRECIO BASE" : "VALOR TABLA (FOB o MSRP)"}
            value={state.fob_or_msrp}
            onChange={(v) => update({ fob_or_msrp: v })}
            color="yellow"
            onHelp={onShowFob}
          />
        )}

        {/* Factor DP — en live va dentro de una sección avanzada colapsada */}
        {!isUsaChile &&
          (() => {
            const dpBlock = (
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
            );
            return live ? (
              <details className="rounded-md border border-(--color-line) px-3 py-2">
                <summary className="cursor-pointer select-none text-xs font-medium text-(--color-ink-soft)">
                  Configuración avanzada
                </summary>
                <div className="mt-3">{dpBlock}</div>
              </details>
            ) : (
              dpBlock
            );
          })()}
      </div>

      {/* Toggle show/hide garantía */}
      <div className="space-y-3">
        <label className="flex cursor-pointer items-center gap-2 select-none">
          <div className="relative">
            <input
              type="checkbox"
              className="sr-only"
              checked={state.showParticipationGuarantee}
              onChange={(e) =>
                update({ showParticipationGuarantee: e.target.checked })
              }
            />
            <div
              className={`h-5 w-9 rounded-full transition-colors ${
                state.showParticipationGuarantee
                  ? "bg-(--color-copper)"
                  : "bg-(--color-line)"
              }`}
            />
            <div
              className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                state.showParticipationGuarantee
                  ? "translate-x-4"
                  : "translate-x-0"
              }`}
            />
          </div>
          <span className="text-xs text-(--color-ink-soft)">
            Mostrar garantía de participación
          </span>
        </label>

        <div
          className={
            state.showParticipationGuarantee
              ? undefined
              : "opacity-40 pointer-events-none"
          }
        >
          <XCell
            label="Garantía de participación"
            value={computed.computed_participation_guarantee}
            onChange={(v) =>
              update({
                participation_guarantee_percent:
                  state.auction > 0
                    ? v / state.auction
                    : state.participation_guarantee_percent,
              })
            }
            defaultValue={
              state.auction * defaults.participation_guarantee_percent
            }
            formulaValue={state.participation_guarantee_percent}
            onFormulaChange={(v) =>
              update({ participation_guarantee_percent: v })
            }
            formulaDefaultValue={defaults.participation_guarantee_percent}
            formulaHint={`Editar % · ahora: ${(state.participation_guarantee_percent * 100).toFixed(2)}% de la subasta`}
            formulaFormat="pct"
            color="yellow"
            onRevert={() =>
              update({
                participation_guarantee_percent:
                  defaults.participation_guarantee_percent,
              })
            }
            onRevertFormula={() =>
              update({
                participation_guarantee_percent:
                  defaults.participation_guarantee_percent,
              })
            }
          />
        </div>
      </div>

      {/* Total — visible aquí solo en desktop */}
      <div className="hidden md:block">
        <QuoteTotalCard
          computed={computed}
          warranty={state.showParticipationGuarantee}
          participationGuaranteePercent={state.participation_guarantee_percent}
          exchangeMode={exchangeMode}
          showBob={showBob}
        />
      </div>
    </div>
  );
}
