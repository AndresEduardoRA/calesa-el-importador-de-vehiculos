"use client";

import { useState } from "react";
import { Search, Loader2, X, Check, Link } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LinkedVehicle } from "./types";

export function LinkBanner({
  lotOrUrl,
  linkedVehicle,
  loading,
  scrapingStatus,
  onChange,
  onSearch,
  onClear,
}: {
  lotOrUrl: string;
  linkedVehicle: LinkedVehicle | null;
  loading: boolean;
  scrapingStatus: "idle" | "loading" | "done" | "error";
  onChange: (v: string) => void;
  onSearch: (v: string) => void;
  onClear: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  if (linkedVehicle) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm">
        <Check size={13} className="shrink-0 text-(--color-pine)" />
        <span className="font-medium truncate">{linkedVehicle.name}</span>
        <span className="text-(--color-ink-faint) shrink-0">· Lote {linkedVehicle.lot}</span>
        <button
          type="button"
          onClick={onClear}
          className="ml-auto shrink-0 rounded p-0.5 text-(--color-ink-faint) hover:text-(--color-rust)"
          title="Desvincular vehículo"
        >
          <X size={13} />
        </button>
      </div>
    );
  }

  if (scrapingStatus === "loading") {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm text-(--color-ink-soft)">
        <Loader2 size={13} className="animate-spin shrink-0" />
        <span>Importando datos desde Copart…</span>
      </div>
    );
  }

  if (expanded) {
    return (
      <div className="flex gap-2">
        <input
          autoFocus
          className="input flex-1 text-sm"
          placeholder="Número de lote o URL de Copart…"
          value={lotOrUrl}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") onSearch(lotOrUrl);
            if (e.key === "Escape") setExpanded(false);
          }}
        />
        <button
          type="button"
          onClick={() => onSearch(lotOrUrl)}
          disabled={loading || !lotOrUrl.trim()}
          className="btn btn-copper btn-sm gap-1.5 shrink-0"
        >
          {loading ? <Loader2 size={13} className="animate-spin" /> : <Search size={13} />}
          Buscar
        </button>
        <button type="button" onClick={() => setExpanded(false)} className="btn btn-ghost btn-sm shrink-0">
          <X size={13} />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setExpanded(true)}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg border border-dashed border-(--color-line) px-3 py-2 text-sm text-(--color-ink-faint) transition-colors hover:border-(--color-copper)/50 hover:text-(--color-ink-soft)",
      )}
    >
      <Link size={13} className="shrink-0" />
      Agregar lote o URL de Copart (opcional)
    </button>
  );
}
