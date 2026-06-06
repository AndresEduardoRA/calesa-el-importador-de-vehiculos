import { cn } from "@/lib/utils";
import { Check, Eye } from "lucide-react";

const STEP_LABELS = ["Vehículo", "Remate", "Tipo", "Impuestos", "Cambio"];

export function StepBar({
  current,
  onPreview,
}: {
  current: number;
  onPreview: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
      {STEP_LABELS.map((label, i) => {
        const idx = i + 1;
        const done = idx < current;
        const active = idx === current;
        return (
          <div key={idx} className="flex items-center gap-1.5">
            <div
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap text-sm",
                active
                  ? "font-semibold text-foreground"
                  : done
                    ? "text-(--color-ink-soft)"
                    : "text-(--color-ink-faint)",
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  active
                    ? "bg-(--color-copper) text-white"
                    : done
                      ? "bg-(--color-ink-soft)/20 text-(--color-ink-soft)"
                      : "bg-(--color-surface-2) text-(--color-ink-faint)",
                )}
              >
                {done ? <Check size={11} /> : idx}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </div>
            {i < STEP_LABELS.length - 1 && (
              <div
                className={cn(
                  "h-px w-6 shrink-0",
                  done ? "bg-(--color-copper)/40" : "bg-(--color-line)",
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
        title="Previsualizar datos ingresados"
      >
        <Eye size={14} />
        <span className="hidden sm:inline">Vista previa</span>
      </button>
    </div>
  );
}
