"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import type { UserRole } from "@/types/database";
import { setPerspective } from "@/features/live/lib/perspective-actions";

export function PerspectiveSwitcher({
  current,
  allowed,
  labels,
}: {
  current: UserRole;
  allowed: UserRole[];
  labels: Record<UserRole, string>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Advisor (o cualquier rol con una sola perspectiva) no ve tabs.
  if (allowed.length <= 1) return null;

  function select(role: UserRole) {
    if (role === current) return;
    startTransition(async () => {
      await setPerspective(role);
      router.refresh();
    });
  }

  return (
    <div
      role="tablist"
      aria-label="Perspectiva"
      className={cn(
        "mb-6 flex gap-1 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1",
        pending && "opacity-60",
      )}
    >
      {allowed.map((role) => {
        const active = role === current;
        return (
          <button
            key={role}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={pending}
            onClick={() => select(role)}
            className={cn(
              "flex-1 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
              active
                ? "bg-(--color-surface) text-(--color-copper) shadow-sm"
                : "text-(--color-ink-soft) hover:text-(--color-ink)",
            )}
          >
            {labels[role]}
          </button>
        );
      })}
    </div>
  );
}
