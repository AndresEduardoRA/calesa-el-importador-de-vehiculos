import { cn, fmtUsd } from "@/lib/utils";
import { useState } from "react";

type XMode = "view" | "edit" | "formula";

export function XCell({
  value,
  onChange,
  format = "usd",
  className,
  formulaValue,
  onFormulaChange,
  formulaHint,
  inputStep,
  color,
}: {
  value: number;
  onChange: (v: number) => void;
  format?: "usd" | "pct" | "raw";
  className?: string;
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
  formulaHint?: string;
  inputStep?: number;
  color?: "yellow" | "green";
}) {
  const [mode, setMode] = useState<XMode>("view");

  function fmt(n: number) {
    if (format === "usd") return fmtUsd(n);
    if (format === "pct") return `${(n * 100).toFixed(2)}%`;
    return String(n);
  }

  if (mode !== "view") {
    const isFormula = mode === "formula";
    const val = isFormula ? (formulaValue ?? 0) : value;
    const handleChange = isFormula ? (onFormulaChange ?? onChange) : onChange;
    return (
      <input
        autoFocus
        type="number"
        className={cn("input tabular w-full text-right", className)}
        value={val || ""}
        onChange={(e) => handleChange(Number(e.target.value) || 0)}
        onBlur={() => setMode("view")}
        onKeyDown={(e) => {
          if (e.key === "Escape" || e.key === "Enter") setMode("view");
        }}
        step={isFormula ? 0.001 : (inputStep ?? 1)}
        placeholder={isFormula ? "%" : ""}
      />
    );
  }

  return (
    <div
      role="button"
      tabIndex={0}
      className={cn(
        "flex h-9 cursor-pointer select-none items-center justify-end rounded border border-(--color-line) px-3 font-mono text-sm transition-colors",
        color === "yellow"
          ? "bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/30"
          : color === "green"
            ? "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:hover:bg-emerald-900/30"
            : "bg-(--color-surface) hover:bg-(--color-surface-2)",
        "hover:border-(--color-copper) focus:outline-none focus:ring-1 focus:ring-(--color-copper)",
        className,
      )}
      onClick={() => setMode("edit")}
      onDoubleClick={onFormulaChange ? () => setMode("formula") : undefined}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === "F2") setMode("edit");
      }}
      title={
        onFormulaChange && formulaHint
          ? `${formulaHint} · doble clic para editar %`
          : onFormulaChange
            ? "clic: edita resultado · doble clic: edita %"
            : undefined
      }
    >
      {fmt(value)}
    </div>
  );
}
