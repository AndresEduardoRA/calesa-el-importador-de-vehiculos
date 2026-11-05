'use client'

import { AlertTriangle, Car, ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Botón "publicación de Facebook": ocupa el lugar donde antes se escribía el
 * título de la cotización, pero NO es un input — es un botón que simula el campo
 * y abre el modal de vehículo (donde vive el flujo real de selección/creación).
 *
 * Jerarquía visual: el **título** manda (mayor peso/tamaño); el nombre real del
 * vehículo es secundario. Sin vehículo muestra un placeholder que invita a
 * seleccionar/crear. `warning` pinta un indicador ámbar (ej. el vehículo ya
 * tiene una cotización entregada) visible sin abrir el modal. `quotedCount`
 * es informativo (no alerta): "ya cotizado" con preventas/finales de
 * cualquier asesor, sin que ninguna sea la entregada — si `warning` está
 * prendido, manda ese (la entregada es lo más importante de saber). `tag` es una
 * píldora neutra a la derecha para un estado del vínculo que no es ninguno de los
 * dos (la ficha dealer «Archivada»).
 */
export function QuoteVehiclePostButton({
  title,
  vehicleName,
  imageUrl,
  warning = false,
  quotedCount = 0,
  tag,
  placeholder = 'Selecciona o crea un vehículo',
  onClick,
}: {
  title: string
  vehicleName?: string | null | undefined
  imageUrl?: string | null | undefined
  warning?: boolean
  quotedCount?: number
  tag?: string | undefined
  placeholder?: string
  onClick: () => void
}) {
  const hasContent = title.trim().length > 0 || (vehicleName?.length ?? 0) > 0
  const heading = title.trim() || vehicleName || ''

  return (
    <button
      type="button"
      onClick={onClick}
      data-testid="quote-vehicle-post-button"
      className={cn(
        'group flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
        'border-blue-300/70 bg-blue-50 hover:border-(--color-copper) hover:bg-blue-100',
        'dark:border-blue-700/50 dark:bg-blue-900/25 dark:hover:bg-blue-900/35',
      )}
    >
      {/* Miniatura / icono */}
      <span className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md border border-(--color-line) bg-(--color-surface-2) text-(--color-ink-faint)">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <Car size={18} />
        )}
      </span>

      {/* Título (manda) + nombre real (secundario) */}
      <span className="min-w-0 flex-1">
        {hasContent ? (
          <>
            <span
              data-testid="quote-vehicle-title"
              className="block truncate text-sm font-semibold text-(--color-ink) sm:text-base"
            >
              {heading}
            </span>
            {vehicleName && (
              <span
                data-testid="quote-vehicle-name"
                className="mt-0.5 block truncate text-xs text-(--color-ink-faint)"
              >
                {vehicleName}
              </span>
            )}
          </>
        ) : (
          <span className="block truncate text-sm text-(--color-ink-soft)">
            {placeholder}
          </span>
        )}
      </span>

      {/* Indicador de estado (visible sin abrir el modal): la entregada manda
        sobre el informativo de "cotizado" — es lo más importante de saber. */}
      {warning ? (
        <span
          className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
          title="Este vehículo ya tiene una cotización entregada"
        >
          <AlertTriangle size={13} />
          <span className="hidden sm:inline">Ya cotizado</span>
        </span>
      ) : (
        quotedCount > 0 && (
          <span
            className="badge badge-copper shrink-0 text-[11px]"
            title={`Este vehículo ya tiene ${quotedCount} cotización${quotedCount === 1 ? '' : 'es'}`}
          >
            Cotizado{quotedCount > 1 ? ` (${quotedCount})` : ''}
          </span>
        )
      )}

      {tag && (
        <span
          className="badge shrink-0 text-[11px]"
          data-testid="quote-vehicle-tag"
        >
          {tag}
        </span>
      )}

      <ChevronRight
        size={18}
        className="shrink-0 text-(--color-ink-faint) transition-colors group-hover:text-(--color-copper)"
      />
    </button>
  )
}
