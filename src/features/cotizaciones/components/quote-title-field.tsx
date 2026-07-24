'use client'

import { Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Input del título de la cotización (ligado a `state.title`) + botón simple para
 * abrir el modal de crear vehículo/entrada de catálogo.
 *
 * Se monta dos veces —en la zona central (arriba de las XCells) y en la columna
 * derecha— y ambos leen/escriben el mismo `state.title`, por lo que la edición
 * es bilateral y automática (una sola fuente de verdad, sin desincronizar).
 */
export function QuoteTitleField({
  title,
  onTitleChange,
  onCreate,
  createTitle,
  label = 'Título',
  placeholder = 'Nombre del vehículo…',
}: {
  title: string
  onTitleChange: (value: string) => void
  /** Si se omite, no se muestra el botón de crear (ej. China sin permisos). */
  onCreate?: (() => void) | undefined
  createTitle?: string
  label?: string
  placeholder?: string
}) {
  const hasValue = title.length > 0
  return (
    <div className="flex items-stretch gap-2">
      <div className="relative flex-1">
        <div
          className={cn(
            'group relative flex h-11 w-full items-center rounded-md border transition-colors',
            'border-blue-300/70 bg-blue-50 hover:bg-blue-100',
            'dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35',
            'hover:border-(--color-copper) focus-within:border-(--color-copper)',
            'focus-within:ring-1 focus-within:ring-(--color-copper)',
          )}
        >
          <span
            className={cn(
              'pointer-events-none absolute left-3 z-10 inline-block select-none overflow-hidden text-ellipsis whitespace-nowrap rounded-sm leading-none transition-all duration-200 ease-out',
              hasValue
                ? 'top-0 max-w-[88%] -translate-y-1/2 bg-(--color-surface) px-1 text-[11px] font-medium text-(--color-copper)'
                : cn(
                    'top-1/2 max-w-[70%] -translate-y-1/2 text-sm text-(--color-ink-soft)',
                    'group-hover:top-0 group-hover:max-w-[88%] group-hover:-translate-y-1/2 group-hover:bg-(--color-surface) group-hover:px-1 group-hover:text-[11px] group-hover:font-medium group-hover:text-(--color-copper)',
                    'group-focus-within:top-0 group-focus-within:max-w-[88%] group-focus-within:-translate-y-1/2 group-focus-within:bg-(--color-surface) group-focus-within:px-1 group-focus-within:text-[11px] group-focus-within:font-medium group-focus-within:text-(--color-copper)',
                  ),
            )}
          >
            {label}
          </span>

          <input
            type="text"
            className="h-full w-full rounded-md bg-transparent pr-3 pl-3 text-sm font-medium outline-none"
            placeholder={hasValue ? placeholder : ''}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
          />
        </div>
      </div>

      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          title={createTitle}
          aria-label={createTitle}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface-2) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
        >
          <Plus size={18} />
        </button>
      )}
    </div>
  )
}
