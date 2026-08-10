'use client'

import { ChevronDown } from 'lucide-react'

/**
 * Accordion de un grupo de filtros. Nativo (`<details>`) para que el estado
 * abierto/cerrado sobreviva sin lógica propia y funcione sin JS.
 */
export function FilterGroup({
  label,
  activeCount,
  defaultOpen = false,
  children,
}: {
  label: string
  activeCount: number
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  return (
    <details
      open={defaultOpen || activeCount > 0}
      className="group border-b border-(--color-line) last:border-b-0"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 py-2.5 text-sm font-medium select-none">
        <span className="min-w-0 truncate">{label}</span>
        {activeCount > 0 && (
          <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-(--color-copper) px-1 text-[10px] font-semibold text-white">
            {activeCount}
          </span>
        )}
        <ChevronDown
          size={14}
          className="ml-auto shrink-0 text-(--color-ink-faint) transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="pb-3.5">{children}</div>
    </details>
  )
}
