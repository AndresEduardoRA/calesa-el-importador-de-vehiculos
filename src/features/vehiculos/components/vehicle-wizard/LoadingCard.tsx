import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/ui";

export function LoadingCard() {
  return (
    <Card className="flex flex-col items-center gap-3 p-12 text-center">
      <Loader2 size={32} className="animate-spin text-(--color-copper)" />
      <p className="font-medium">Verificando lote…</p>
      <p className="text-sm text-(--color-ink-soft)">
        Comprobando si el lote ya existe en el sistema.
      </p>
    </Card>
  );
}
