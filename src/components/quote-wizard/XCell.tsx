"use client";

import { useState } from "react";
import { HelpCircle, RotateCcw } from "lucide-react";
import { fmtUsd, cn } from "@/lib/utils";

type XMode = "view" | "edit" | "formula";

export function XCell({
  value,
  onChange,
  defaultValue,
  format = "usd",
  className,
  formulaValue,
  onFormulaChange,
  formulaHint,
  formulaFormat,
  inputStep,
  color,
  label,
  onHelp,
}: {
  value: number;
  onChange: (v: number) => void;
  defaultValue?: number;
  format?: "usd" | "pct" | "raw";
  className?: string;
  formulaValue?: number;
  onFormulaChange?: (v: number) => void;
  formulaHint?: string;
  /** Formato del valor secundario (clickeable para editar). */
  formulaFormat?: "usd" | "pct" | "raw";
  inputStep?: number;
  color?: "yellow" | "green";
  label?: string;
  onHelp?: () => void;
}) {
  const [mode, setMode] = useState<XMode>("view");
  const [draft, setDraft] = useState<string | null>(null);

  function fmt(n: number) {
    if (format === "usd") return fmtUsd(n);
    if (format === "pct") return `${(n * 100).toFixed(2)}%`;
    return String(n);
  }

  function fmtF(n: number) {
    if (formulaFormat === "usd") return fmtUsd(n);
    if (formulaFormat === "pct") return `${(n * 100).toFixed(2)}%`;
    return String(n);
  }

  const isModified = defaultValue !== undefined && value !== defaultValue;
  const editing = mode !== "view";
  const isFormula = mode === "formula";

  // En modo formula con formato pct, mostramos y editamos el valor ×100
  const formulaRaw = formulaValue ?? 0;
  const propVal = isFormula
    ? formulaFormat === "pct" ? formulaRaw * 100 : formulaRaw
    : format === "pct" ? value * 100 : value;
  const commit = isFormula
    ? (v: number) => (onFormulaChange ?? onChange)(formulaFormat === "pct" ? v / 100 : v)
    : format === "pct" ? (v: number) => onChange(v / 100) : onChange;

  const step = isFormula
    ? (formulaFormat === "pct" ? 0.1 : 1)
    : format === "pct" ? (inputStep ?? 1) * 100 : (inputStep ?? 1);

  function enterEdit(m: XMode) {
    setDraft(String(propVal || ""));
    setMode(m);
  }

  function confirmEdit() {
    if (draft !== null) commit(Number(draft) || 0);
    setDraft(null);
    setMode("view");
  }

  function cancelEdit() {
    setDraft(null);
    setMode("view");
  }

  return (
    <div
      className={cn(
        "group relative flex h-11 w-full items-center rounded-md border transition-colors",
        color === "yellow"
          ? "border-amber-300/70 bg-amber-50 hover:bg-amber-100 dark:border-amber-700/50 dark:bg-amber-900/25 dark:hover:bg-amber-900/35"
          : color === "green"
            ? "border-emerald-300/70 bg-emerald-50 hover:bg-emerald-100 dark:border-emerald-700/50 dark:bg-emerald-900/25 dark:hover:bg-emerald-900/35"
            : "border-(--color-line) bg-(--color-surface) hover:bg-(--color-surface-2)",
        "hover:border-(--color-copper) focus-within:border-(--color-copper) focus-within:ring-1 focus-within:ring-(--color-copper)",
        isModified && "ring-1 ring-(--color-copper)/30",
        className,
      )}
    >
      {/* Floating label */}
      {label && (
        <span
          className={cn(
            "pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out",
            "top-1/2 max-w-[58%] -translate-y-1/2 text-sm text-(--color-ink-soft)",
            "group-hover:top-0 group-hover:max-w-[88%] group-hover:-translate-y-1/2 group-hover:bg-(--color-surface) group-hover:px-1 group-hover:text-[11px] group-hover:font-medium group-hover:text-(--color-copper)",
            "group-focus-within:top-0 group-focus-within:max-w-[88%] group-focus-within:-translate-y-1/2 group-focus-within:bg-(--color-surface) group-focus-within:px-1 group-focus-within:text-[11px] group-focus-within:font-medium group-focus-within:text-(--color-copper)",
          )}
        >
          {label}
        </span>
      )}

      {editing ? (
        <input
          autoFocus
          type="number"
          aria-label={label}
          className="h-full w-full rounded-md bg-transparent px-3 text-right font-mono text-base font-semibold tabular-nums outline-none"
          value={draft ?? ""}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={confirmEdit}
          onKeyDown={(e) => {
            if (e.key === "Enter") confirmEdit();
            if (e.key === "Escape") cancelEdit();
          }}
          step={step}
        />
      ) : (
        <>
          <button
            type="button"
            aria-label={label}
            className="flex h-full flex-1 cursor-pointer select-none items-center justify-end gap-1.5 rounded-md px-3 outline-none"
            onClick={() => enterEdit("edit")}
            onKeyDown={(e) => {
              if (e.key === "F2") enterEdit("edit");
            }}
          >
            <span className="font-mono text-base font-semibold tabular-nums">
              {fmt(value)}
            </span>
          </button>

          {/* Indicador secundario clickeable para editar el valor alternativo */}
          {formulaValue !== undefined && onFormulaChange && (
            <button
              type="button"
              onClick={() => enterEdit("formula")}
              title={formulaHint ?? "Editar este valor"}
              className="mr-1.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
            >
              {fmtF(formulaRaw)}
            </button>
          )}
        </>
      )}

      {/* Botón de ayuda */}
      {onHelp && !editing && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onHelp(); }}
          title="Ver tabla de referencia"
          className="mr-1 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-copper)/10 hover:text-(--color-copper)"
        >
          <HelpCircle size={13} />
        </button>
      )}

      {/* Botón de reset */}
      {isModified && !editing && (
        <button
          type="button"
          onClick={() => onChange(defaultValue!)}
          title={`Revertir a ${fmt(defaultValue!)}`}
          className="mr-1.5 shrink-0 rounded p-1 text-(--color-ink-faint) transition-colors hover:bg-(--color-rust)/10 hover:text-(--color-rust)"
        >
          <RotateCcw size={11} />
        </button>
      )}
    </div>
  );
}
