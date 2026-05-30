"use client";

import { useState } from "react";
import { Plus, Minus } from "lucide-react";
import { faqs } from "@/data/faqs";

export function FaqAccordion() {
  const [open, setOpen] = useState<number | null>(null);

  return (
    <div className="space-y-3">
      {faqs.map((faq, i) => {
        const isOpen = open === i;
        return (
          <div
            key={i}
            className={`rounded-2xl border transition-all duration-300 ${
              isOpen
                ? "border-brand-300 shadow-md shadow-brand-500/10 dark:border-brand-700"
                : "border-(--color-line) hover:border-(--color-line-strong) hover:shadow-sm"
            }`}
          >
            <button
              onClick={() => setOpen(isOpen ? null : i)}
              className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left"
              aria-expanded={isOpen}
            >
              <span
                className={`font-medium leading-snug transition-colors duration-200 ${
                  isOpen
                    ? "text-brand-600 dark:text-brand-400"
                    : "text-(--color-ink)"
                }`}
              >
                {faq.question}
              </span>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-all duration-300 ${
                  isOpen
                    ? "bg-brand-500 text-white"
                    : "bg-(--color-surface-2) text-(--color-ink-faint)"
                }`}
              >
                {isOpen ? <Minus size={13} /> : <Plus size={13} />}
              </span>
            </button>

            {/* CSS grid trick for smooth height animation */}
            <div
              className="grid transition-all duration-300 ease-in-out"
              style={{ gridTemplateRows: isOpen ? "1fr" : "0fr" }}
            >
              <div className="overflow-hidden">
                <p className="px-6 pb-5 text-sm leading-relaxed text-(--color-ink-soft)">
                  {faq.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
