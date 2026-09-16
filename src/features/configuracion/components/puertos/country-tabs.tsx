'use client'

import type { CountryGroup } from '@/features/configuracion/lib/ports-country'

interface CountryTabsProps {
  groups: readonly CountryGroup[]
  active: string
  onChange: (country: string) => void
}

export function CountryTabs({ groups, active, onChange }: CountryTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="País"
      className="flex flex-wrap gap-1.5 border-b border-(--color-line) pb-2"
    >
      {groups.map((group) => {
        const isActive = group.country === active
        return (
          <button
            key={group.country}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(group.country)}
            className={`flex min-h-11 items-center rounded-lg px-3 py-1.5 text-sm font-medium transition md:min-h-0 ${
              isActive
                ? 'bg-(--color-copper) text-white'
                : 'text-(--color-ink-soft) hover:bg-(--color-surface-2)'
            }`}
          >
            {group.country}
            <span
              className={
                isActive
                  ? 'ml-1.5 text-white/75'
                  : 'ml-1.5 text-(--color-ink-faint)'
              }
            >
              {group.ports.length}
            </span>
          </button>
        )
      })}
    </div>
  )
}
