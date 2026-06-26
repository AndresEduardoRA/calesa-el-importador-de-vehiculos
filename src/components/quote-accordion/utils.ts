export function snapNum(
  snap: Record<string, unknown> | null,
  key: string,
): number | undefined {
  const v = snap?.[key];
  return typeof v === "number" ? v : undefined;
}

export function snapStr(
  snap: Record<string, unknown> | null,
  key: string,
): string | undefined {
  const v = snap?.[key];
  return typeof v === "string" ? v : undefined;
}

export const fmtRate = (n?: number) =>
  n == null ? "—" : n.toLocaleString("es-BO", { maximumFractionDigits: 2 });

export const fmtPct = (n?: number) =>
  n == null || n === 0
    ? ""
    : ` (${(n * 100).toLocaleString("es-BO", { maximumFractionDigits: 2 })}%)`;
