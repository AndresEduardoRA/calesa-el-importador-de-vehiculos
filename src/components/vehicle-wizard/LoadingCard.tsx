import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui";
import type { LoadingPhase } from "./types";

export function LoadingCard({ phase }: { phase: LoadingPhase }) {
  return (
    <Card className="flex flex-col items-center gap-3 p-12 text-center">
      <Loader2 size={32} className="animate-spin text-(--color-copper)" />
      <p className="font-medium">
        {phase === "checking" ? "Verificando lote…" : "Importando datos del vehículo…"}
      </p>
      <p className="text-sm text-(--color-ink-soft)">
        {phase === "checking"
          ? "Comprobando si el lote ya existe en el sistema."
          : "Esto puede tardar unos segundos."}
      </p>
    </Card>
  );
}
