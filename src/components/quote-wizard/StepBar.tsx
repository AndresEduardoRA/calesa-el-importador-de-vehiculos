"use client";

import { Check, Eye } from "lucide-react";
import { cn } from "@/lib/utils";

const STEP_LABELS = ["Vehículo", "Remate", "Tipo", "Impuestos", "Cambio"];

export function StepBar({
  current,
  onNavigate,
  onPreview,
}: {
  current: number;
  onNavigate: (step: number) => void;
  onPreview: () => void;
}) {
  return (
    <div className="flex items-center gap-1 overflow-x-auto pb-1">
      {STEP_LABELS.map((label, i) => {
        const idx = i + 1;
        const done = idx < current;
        const active = idx === current;
        return (
          <div key={idx} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onNavigate(idx)}
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded px-1.5 py-1 text-sm transition-colors",
                active
                  ? "font-semibold text-foreground"
                  : done
                    ? "text-(--color-ink-soft) hover:text-foreground"
                    : "text-(--color-ink-faint) hover:text-(--color-ink-soft)",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-colors",
                  active
                    ? "bg-(--color-copper) text-white"
                    : done
                      ? "bg-(--color-copper)/15 text-(--color-copper)"
                      : "bg-(--color-surface-2) text-(--color-ink-faint)",
                )}
              >
                {done ? <Check size={11} /> : idx}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </button>
            {i < STEP_LABELS.length - 1 && (
              <div
                className={cn(
                  "h-px w-5 shrink-0",
                  done ? "bg-(--color-copper)/30" : "bg-(--color-line)",
                )}
              />
            )}
          </div>
        );
      })}
      <div className="flex-1" />
      <button
        type="button"
        onClick={onPreview}
        className="btn btn-ghost btn-sm shrink-0 gap-1.5"
        title="Ver todos los datos ingresados"
      >
        <Eye size={14} />
        <span className="hidden sm:inline">Vista previa</span>
      </button>
    </div>
  );
}
