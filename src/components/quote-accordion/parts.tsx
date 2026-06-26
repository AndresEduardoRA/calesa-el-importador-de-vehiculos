import { initials } from "@/lib/utils";

export function BrandGlyph({
  path,
  color,
  size = 18,
}: {
  path: string;
  color?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={color ?? "currentColor"}
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

export function BreakdownRow({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span
        className={accent ? "text-(--color-ink)" : "text-(--color-ink-soft)"}
      >
        {label}
      </span>
      <span
        className={`tabular-nums ${strong ? "font-semibold" : "font-medium"}`}
      >
        {value}
      </span>
    </div>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-[11px] font-semibold uppercase tracking-wide text-(--color-ink-faint)">
      {children}
    </p>
  );
}

export function Avatar({ name }: { name: string }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-(--color-surface-2) text-xs font-semibold text-(--color-ink-soft)">
      {initials(name) || "?"}
    </span>
  );
}
