'use client'

import { useState } from 'react'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DetailTabItem {
  key: string
  label: string
  icon: React.ReactNode
  count?: number
  /**
   * Estado de completitud del tab (opcional). Cuando se define, pinta un punto
   * de estado: apagado = incompleto, check copper = completo. El tab sigue
   * siendo clickeable en ambos casos.
   */
  complete?: boolean
  showLabel?: boolean
  content: React.ReactNode
}

/** Tabs de una columna de detalle: un contenido voluminoso visible a la vez. */
export function DetailTabs({
  tabs,
  ariaLabel,
}: {
  tabs: DetailTabItem[]
  ariaLabel: string
}) {
  const [active, setActive] = useState(tabs[0]?.key)
  const current = tabs.find((t) => t.key === active) ?? tabs[0]

  return (
    <div className="card p-5 space-y-3">
      <h2 className="text-sm md:text-md font-semibold text-center">
        {current?.label}
      </h2>
      <hr />

      <div
        role="tablist"
        aria-label={ariaLabel}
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
              title={tab.label}
            >
              {tab.complete != null &&
                (tab.complete ? (
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-(--color-copper) text-white">
                    <Check size={11} strokeWidth={3} />
                  </span>
                ) : (
                  <span className="h-2 w-2 rounded-full bg-(--color-ink-faint)/50" />
                ))}
              {tab.icon}
              {tab.showLabel === false ? null : tab.label}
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
