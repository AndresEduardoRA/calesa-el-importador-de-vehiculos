'use client'

import { cn } from '@/lib/utils'
import { IMPORT_SOURCE_LABEL } from '@/lib/import-source'
import type { ImportSource } from '@/types/database'

/** Selector de origen. `origins` dice qué tabs hay —fórmulas tiene los cuatro;
 * plantillas, los que tienen tarjeta— y `dirty` marca con un punto el tab cuyo
 * borrador tiene cambios sin guardar, para no perderlos de vista al cambiar de
 * tab. El rótulo es el de `IMPORT_SOURCE_LABEL`, el mismo del badge. */
export function OriginTabs<S extends ImportSource>({
  origins,
  active,
  dirty,
  onChange,
}: {
  origins: readonly S[]
  active: S
  dirty: Partial<Record<S, boolean>>
  onChange: (source: S) => void
}) {
  return (
    <div className="flex gap-1 overflow-x-auto border-b border-(--color-line)">
      {origins.map((key) => (
        <button
          key={key}
          type="button"
          onClick={() => onChange(key)}
          className={cn(
            'relative flex min-h-11 shrink-0 items-center px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors lg:min-h-0',
            active === key
              ? 'border-b-2 border-(--color-copper) text-(--color-ink)'
              : 'text-(--color-ink-soft) hover:text-(--color-ink)',
          )}
        >
          {IMPORT_SOURCE_LABEL[key] ?? key}
          {dirty[key] && (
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
