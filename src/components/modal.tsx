"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
  noPadding = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  size?: "sm" | "md" | "lg" | "full";
  noPadding?: boolean;
}) {
  useEffect(() => {
    if (!open) return;

    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }

    document.addEventListener("keydown", handleKey);

    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const maxW =
    size === "sm"
      ? "max-w-md"
      : size === "lg"
        ? "max-w-2xl"
        : size === "full"
          ? "max-w-6xl"
          : "max-w-xl";

  const heightClass =
    size === "full"
      ? "h-[calc(100dvh-1rem)] sm:h-[calc(100dvh-2rem)]"
      : "max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)]";

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`flex w-full flex-col ${maxW} ${heightClass} overflow-hidden rounded-xl border border-(--color-line) bg-(--color-paper) shadow-xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-(--color-line) p-4">
          <h2 className="truncate font-semibold">{title}</h2>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost btn-sm"
            aria-label="Cerrar"
          >
            <X size={14} />
          </button>
        </div>

        <div
          className={`min-h-0 flex-1 ${
            noPadding ? "flex flex-col overflow-hidden" : "overflow-y-auto p-4"
          }`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
