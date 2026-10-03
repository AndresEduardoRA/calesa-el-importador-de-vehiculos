'use client'

import { ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Fila genérica de un selector del cotizador (vehículo, cliente…): clic en la
 * fila selecciona, la flecha de la derecha abre el detalle (única forma de
 * navegar). Altura fija (vía `heightClassName`) e idéntica entre las filas
 * de un mismo selector; el resaltado de selección es la única diferencia
 * visual entre una fila normal y la ya seleccionada.
 */
export function QuotePickerRow({
  selected = false,
  selectedLabel = 'Seleccionado',
  heightClassName = 'h-24',
  leading,
  title,
  meta,
  extra,
  actions,
  onSelect,
  onOpenDetail,
}: {
  selected?: boolean
  selectedLabel?: string
  heightClassName?: string
  leading?: React.ReactNode
  title: React.ReactNode
  meta?: React.ReactNode
  extra?: React.ReactNode
  actions?: React.ReactNode
  onSelect: () => void
  onOpenDetail?: (() => void) | undefined
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        // Sólo si el foco está en la card: los keydown de un modal o botón interno suben hasta acá.
        if (e.target !== e.currentTarget) {
          return
        }
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        'flex items-center gap-3 overflow-hidden rounded-lg border p-2.5 text-left transition-colors cursor-pointer',
        heightClassName,
        selected
          ? 'border-(--color-copper) bg-(--color-copper)/5 ring-1 ring-(--color-copper)'
          : 'border-(--color-line) hover:border-(--color-copper)/50 hover:bg-(--color-surface-2)',
      )}
    >
      {leading}

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2">
          {title}
          {selected && (
            <span className="shrink-0 whitespace-nowrap rounded-full bg-(--color-copper)/15 px-2 py-0.5 text-[11px] font-medium text-(--color-copper)">
              {selectedLabel}
            </span>
          )}
        </div>
        {meta}
        {extra}
      </div>

      <div
        className="flex shrink-0 items-center gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {actions}
        {onOpenDetail && (
          <button
            type="button"
            onClick={onOpenDetail}
            className="btn btn-ghost btn-sm"
            title="Ver detalle"
            aria-label="Ver detalle"
          >
            <ArrowRight size={16} />
          </button>
        )}
      </div>
    </div>
  )
}
