'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

export interface LeadDetailTabItem {
  key: string
  label: string
  icon: React.ReactNode
  count?: number
  content: React.ReactNode
}

/** Tabs de la columna principal: un contenido voluminoso visible a la vez. */
export function LeadDetailTabs({ tabs }: { tabs: LeadDetailTabItem[] }) {
  const [active, setActive] = useState(tabs[0]?.key)
  const current = tabs.find((t) => t.key === active) ?? tabs[0]

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Detalle del lead"
        className="flex gap-1 overflow-x-auto border-b border-(--color-line)"
      >
        {tabs.map((tab) => {
          const isActive = tab.key === current?.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(tab.key)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors',
                isActive
                  ? 'border-(--color-copper) text-(--color-ink)'
                  : 'border-transparent text-(--color-ink-faint) hover:text-(--color-ink-soft)',
              )}
            >
              {tab.icon}
              {tab.label}
              {!!tab.count && (
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-xs',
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

      {current?.content}
    </div>
  )
}
