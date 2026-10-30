'use client'

import { useState } from 'react'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import { useVehicleUpdateAccess } from '@/features/cotizaciones/hooks/use-vehicle-update-access'
import type { VehicleSectionProps } from './types'
import { VehicleQuickFind } from './vehicle-quick-find'
import { VehiclePickerList } from './vehicle-picker-list'

/** Encabezado de sección dentro del modal de vehículo. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-faint)">
      {children}
    </p>
  )
}

/**
 * Contenido del modal **Vehículo** (USA), en una sola columna con orden y
 * jerarquía fijos (de arriba a abajo):
 *
 * 1. Título de la cotización.
 * 2. Campo único: pegar link/lote de Copart (importar, con todas sus
 *    protecciones) o escribir texto libre (busca en la lista de abajo). El
 *    botón "+" de crear manualmente vive a la derecha de este campo.
 * 3. Lista de vehículos en subasta, en su propia card: el vehículo vinculado
 *    (si existe) y el orden viven en el header fijo de esa card —en vez de
 *    repetirse aparte, es la misma `QuoteVehicleCard` resaltada, sin datos
 *    duplicados—, las filas scrollean en medio y no hay scroll estructural
 *    del modal completo.
 */
export function VehicleSection({
  title,
  linkedVehicle,
  vehicleIncomplete,
  onTitleChange,
  onSelectVehicle,
  onOpenCreate,
  onImported,
  onUnlinkVehicle,
  onEditVehicle,
  onOpenDetail,
  deliveredWarning,
  quoteHistory,
  onPreviewQuote,
}: VehicleSectionProps) {
  const [query, setQuery] = useState('')
  // El lápiz de editar sólo se muestra a quien la base le deja actualizar ese
  // vehículo: el mismo criterio que decide «Actualizar» en el panel. Mientras
  // no se sabe, no se muestra.
  const updateAccess = useVehicleUpdateAccess(linkedVehicle?.id)

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-5"
      data-vehicle-update-access={
        linkedVehicle ? (updateAccess ?? 'loading') : undefined
      }
    >
      <section className="shrink-0">
        <SectionLabel>Título de la cotización</SectionLabel>
        <QuoteTitleField title={title} onTitleChange={onTitleChange} />
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>Buscar o importar vehículo</SectionLabel>
        <div className="shrink-0">
          <VehicleQuickFind
            linkedVehicleId={linkedVehicle?.id}
            onImported={onImported}
            onSelectExisting={onSelectVehicle}
            onSearchQueryChange={setQuery}
            onOpenCreate={onOpenCreate}
            onEditLinked={onEditVehicle}
          />
        </div>

        <div className="mt-3 min-h-0 flex-1">
          <VehiclePickerList
            query={query}
            linkedVehicle={linkedVehicle}
            vehicleIncomplete={vehicleIncomplete}
            deliveredWarning={deliveredWarning}
            quoteHistory={quoteHistory}
            onPreviewQuote={onPreviewQuote}
            onEditVehicle={
              updateAccess === 'allowed' ? onEditVehicle : undefined
            }
            onUnlinkVehicle={onUnlinkVehicle}
            onSelect={(v) =>
              onSelectVehicle({
                id: v.id,
                lot: v.lot,
                name: v.name,
                image_url: v.image_url,
              })
            }
            onOpenDetail={onOpenDetail}
          />
        </div>
      </section>
    </div>
  )
}
