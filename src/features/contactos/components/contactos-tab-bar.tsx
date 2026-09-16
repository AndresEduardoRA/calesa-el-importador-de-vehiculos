'use client'

import { cn } from '@/lib/utils'

export interface ContactosTabItem {
  key: string
  label: string
  count?: number
}

export function ContactosTabBar({
  tabs,
  active,
  onChange,
}: {
  tabs: ContactosTabItem[]
  active: string
  onChange: (key: string) => void
}) {
  return (
    <div
      role="tablist"
      aria-label="Secciones de Contactos"
      className="flex items-center gap-0.5 border-b border-(--color-line)"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === active
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={cn(
              'flex min-h-11 items-center gap-1.5 border-b-2 px-3.5 text-[13.5px] transition-colors',
              isActive
                ? 'border-(--color-copper) font-semibold text-(--color-ink)'
                : 'border-transparent font-medium text-(--color-ink-faint) hover:text-(--color-ink-soft)',
            )}
          >
            {tab.label}
            {tab.count != null && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px text-[11px] font-semibold',
                  isActive
                    ? 'bg-copper-soft text-(--color-copper-dark)'
                    : 'bg-(--color-surface-3) text-(--color-ink-soft)',
                )}
              >
                {tab.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
