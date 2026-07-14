"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Flag, Ship } from "lucide-react";
import { QuoteWizard } from "@/features/cotizaciones/components/quote-wizard/quote-wizard";
import { ChinaQuoteWizard, type ChinaPrefill } from "@/features/cotizaciones/components/china-quote-wizard";
import { useLive } from "@/features/live/components/live-provider";
import type { WizardPrefill } from "@/features/cotizaciones/components/quote-wizard/types";
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
  CatalogVehicleImage,
  LeadSafe,
  Vehicle,
} from "@/types/database";

export type CatalogVehicleCard = CatalogVehicle & {
  images: Pick<CatalogVehicleImage, "url">[];
};

type ImportSource = "usa" | "china";
type ExchangeMode = "official" | "blue" | "both";

const EXCHANGE_MODE_OPTIONS: { value: ExchangeMode; label: string }[] = [
  { value: "official", label: "Oficial" },
  { value: "blue", label: "Paralelo" },
  // { value: "both", label: "Ambos" },
];

export function NewQuoteSwitcher({
  settings,
  vehicles,
  leads,
  asesor,
  usaPrefill,
  categories,
  catalogVehicles,
  chinaPrefill,
  canManageCatalog = false,
  initialSource = "usa",
  currentUserId,
  currentUserRole,
  initialExchangeMode,
  initialShowBob,
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  asesor: string;
  usaPrefill?: WizardPrefill;
  categories: CatalogCategory[];
  catalogVehicles: CatalogVehicleCard[];
  chinaPrefill?: ChinaPrefill;
  canManageCatalog?: boolean;
  initialSource?: ImportSource;
  currentUserId?: string;
  currentUserRole?: string;
  /** Preset al "cotizar de nuevo" desde una cotización existente; si no viene, se usa el default de app_settings. */
  initialExchangeMode?: ExchangeMode;
  initialShowBob?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [source, setSource] = useState<ImportSource>(initialSource);
  const [exchangeMode, setExchangeMode] = useState<ExchangeMode>(
    initialExchangeMode ?? (settings.quote_exchange_mode as ExchangeMode) ?? "both",
  );
  const [showBob, setShowBob] = useState<boolean>(
    initialShowBob ?? settings.quote_show_bob ?? false,
  );
  const live = useLive();

  // En live: cotización siempre en paralelo (blue) y sin bolivianos; los
  // controles de cambio/bolivianos se ocultan (ver más abajo).
  const effExchangeMode: ExchangeMode = live ? "blue" : exchangeMode;
  const effShowBob = live ? false : showBob;

  // Refleja el tab en ?source= para que persista al recargar.
  const selectSource = (next: ImportSource) => {
    setSource(next);
    const params = new URLSearchParams(Array.from(searchParams.entries()));
    params.set("source", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-4">
      {/* ── Selector de origen + modo de cambio de la cotización ─────────── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex gap-1.5 rounded-lg border border-(--color-line) bg-(--color-surface) p-1">
          <button
            type="button"
            onClick={() => selectSource("usa")}
            className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              source === "usa"
                ? "bg-(--color-copper) text-white"
                : "text-(--color-ink-soft) hover:bg-(--color-surface-2)"
            }`}
          >
            <Flag size={14} /> USA
          </button>
          <button
            type="button"
            onClick={() => selectSource("china")}
            className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              source === "china"
                ? "bg-(--color-copper) text-white"
                : "text-(--color-ink-soft) hover:bg-(--color-surface-2)"
            }`}
          >
            <Ship size={14} /> China
          </button>
        </div>

        {!live && (
          <div className="inline-flex gap-1.5 rounded-lg border border-(--color-line) bg-(--color-surface) p-1">
            {EXCHANGE_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setExchangeMode(opt.value)}
                className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  exchangeMode === opt.value
                    ? "bg-(--color-copper) text-white"
                    : "text-(--color-ink-soft) hover:bg-(--color-surface-2)"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        {!live && (
          <label className="flex items-center gap-2 text-sm text-(--color-ink-soft)">
            <input
              type="checkbox"
              checked={showBob}
              onChange={(e) => setShowBob(e.target.checked)}
            />
            Mostrar total en bolivianos
          </label>
        )}
      </div>

      {source === "usa" ? (
        <QuoteWizard
          settings={settings}
          vehicles={vehicles}
          leads={leads}
          prefill={usaPrefill}
          asesor={asesor}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
          exchangeMode={effExchangeMode}
          showBob={effShowBob}
        />
      ) : (
        <ChinaQuoteWizard
          settings={settings}
          categories={categories}
          vehicles={catalogVehicles}
          prefill={chinaPrefill}
          asesor={asesor}
          canManageCatalog={canManageCatalog}
          exchangeMode={effExchangeMode}
          showBob={effShowBob}
        />
      )}
    </div>
  );
}
