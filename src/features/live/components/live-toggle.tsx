"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Radio } from "lucide-react";
import { useLive } from "@/features/live/components/live-provider";
import { setLiveMode } from "@/lib/live-actions";
import { cn } from "@/lib/utils";

// Toggle ON/OFF del Modo Live. Cualquier rol. Patrón cookie + router.refresh()
// (mismo estilo que ThemeToggle / PerspectiveSwitcher).
export function LiveToggle() {
  const live = useLive();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      await setLiveMode(!live);
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-label={live ? "Desactivar modo live" : "Activar modo live"}
      aria-pressed={live}
      className={cn(
        "inline-flex items-center justify-center gap-2 h-11 rounded-full border px-4 py-2 text-sm font-medium transition-colors duration-200",
        pending && "opacity-60",
        live
          ? "border-brand-600 bg-brand-500 text-white"
          : "border-(--color-line-strong) bg-(--color-surface) text-foreground",
      )}
    >
      <Radio size={16} className={cn("shrink-0", live && "animate-pulse")} />
      <span className="hidden sm:block">{live ? "En vivo" : "Live"}</span>
    </button>
  );
}
