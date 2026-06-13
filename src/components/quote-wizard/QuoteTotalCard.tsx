import { fmtBob, fmtUsd } from "@/lib/utils";
import type { QuoteComputed } from "./wizard-view-types";

export function QuoteTotalCard({ computed }: { computed: QuoteComputed }) {
  return (
    <div className="card bg-(--color-ink) p-5 text-(--color-paper)">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Total USD
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {fmtUsd(computed.computed_total_usd_blue)}
          </p>
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Aprox. Bs
          </p>
          <p className="mt-1 text-lg font-medium tabular-nums">
            {fmtBob(computed.computed_total_bob)}
          </p>
        </div>
      </div>

      {computed.computed_participation_guarantee > 0 && (
        <div className="mt-3 flex items-center justify-between rounded-md bg-amber-50 px-2.5 py-1.5 text-xs dark:bg-amber-900/20">
          <span className="text-amber-700">Garantía (15%)</span>
          <span className="font-medium tabular-nums text-amber-800">
            {fmtUsd(computed.computed_participation_guarantee)}
          </span>
        </div>
      )}
    </div>
  );
}
