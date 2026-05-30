import { cn } from "@/lib/utils";
import type { WizardStep } from "./types";

export function StepIndicator({ step }: { step: WizardStep }) {
  const atForm = step === "form";
  return (
    <div className="flex items-center gap-2 text-sm text-[var(--color-ink-soft)]">
      <span className={cn("font-medium", !atForm && "text-[var(--color-copper)]")}>
        1. URL
      </span>
      <span aria-hidden>→</span>
      <span className={cn("font-medium", atForm && "text-[var(--color-copper)]")}>
        2. Datos del vehículo
      </span>
    </div>
  );
}
