"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Flag, Ship } from "lucide-react";
import { QuoteWizard } from "@/components/quote-wizard/quote-wizard";
import { ChinaQuoteWizard, type ChinaPrefill } from "@/components/china-quote-wizard";
import type { WizardPrefill } from "@/components/quote-wizard/types";
import type {
  AppSettings,
  CatalogCategory,
  CatalogVehicle,
  LeadSafe,
  Vehicle,
} from "@/types/database";

type ImportSource = "usa" | "china";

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
}: {
  settings: AppSettings;
  vehicles: Pick<Vehicle, "id" | "name" | "lot">[];
  leads: Pick<LeadSafe, "id" | "full_name">[];
  asesor: string;
  usaPrefill?: WizardPrefill;
  categories: CatalogCategory[];
  catalogVehicles: CatalogVehicle[];
  chinaPrefill?: ChinaPrefill;
  canManageCatalog?: boolean;
  initialSource?: ImportSource;
  currentUserId?: string;
  currentUserRole?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [source, setSource] = useState<ImportSource>(initialSource);

  // Refleja el tab en ?source= para que persista al recargar.
  const selectSource = (next: ImportSource) => {
    setSource(next);
    const params = new URLSearchParams(Array.from(searchParams.entries()));
    params.set("source", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-4">
      {/* ── Selector de origen ──────────────────────────────────────────── */}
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

      {source === "usa" ? (
        <QuoteWizard
          settings={settings}
          vehicles={vehicles}
          leads={leads}
          prefill={usaPrefill}
          asesor={asesor}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      ) : (
        <ChinaQuoteWizard
          settings={settings}
          categories={categories}
          vehicles={catalogVehicles}
          prefill={chinaPrefill}
          asesor={asesor}
          canManageCatalog={canManageCatalog}
        />
      )}
    </div>
  );
}
