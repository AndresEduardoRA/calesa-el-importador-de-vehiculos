'use client'

import { cn } from '@/lib/utils'
import type { ImportSource } from '@/types/database'

const ORIGINS: { key: ImportSource; label: string }[] = [
  { key: 'usa', label: 'USA' },
  { key: 'china', label: 'China' },
  { key: 'office', label: 'Oficina' },
]

/** Selector de origen. `dirty` marca con un punto el tab cuyo borrador tiene
 * cambios sin guardar, para no perderlos de vista al cambiar de tab. */
export function OriginTabs({
  active,
  dirty,
  onChange,
}: {
  active: ImportSource
  dirty: Partial<Record<ImportSource, boolean>>
  onChange: (source: ImportSource) => void
}) {
  return (
    <div className="flex gap-1 border-b border-(--color-line)">
      {ORIGINS.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          className={cn(
            'relative flex min-h-11 items-center px-4 py-2 text-sm font-medium transition-colors lg:min-h-0',
            active === o.key
              ? 'border-b-2 border-(--color-copper) text-(--color-ink)'
              : 'text-(--color-ink-soft) hover:text-(--color-ink)',
          )}
        >
          {o.label}
          {dirty[o.key] && (
            <span
              title="Cambios sin guardar"
              className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-(--color-amber)"
            />
          )}
        </button>
      ))}
    </div>
  )
}
