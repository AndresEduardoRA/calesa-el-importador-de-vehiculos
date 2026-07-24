'use client'

import { Eye, FileClock, User2 } from 'lucide-react'
import { relativeTime } from '@/lib/utils'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import type { VehicleSectionProps } from './types'
import { CopartImporter } from './copart-importer'
import { LinkedVehicleCard } from './linked-vehicle-card'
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
 * Contenido del modal **Vehículo** (USA), organizado en secciones con jerarquía
 * clara (mobile: una columna; desktop: campos relacionados en dos columnas,
 * bloques largos a ancho completo):
 *
 * 1. Aviso "ya tiene cotización" (si aplica) — dentro de este mismo modal.
 * 2. Título de la cotización + tarjeta del vehículo vinculado.
 * 3. Importar desde Copart (link/lote) o crear manualmente.
 * 4. Buscar y elegir un vehículo en subasta.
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
}: VehicleSectionProps) {
  return (
    <div className="space-y-5">
      {/* 1 · Aviso: el vehículo ya tiene una cotización entregada */}
      {deliveredWarning && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300/70 bg-amber-50 px-4 py-3 text-sm dark:border-amber-700/50 dark:bg-amber-900/20">
          <FileClock
            size={18}
            className="shrink-0 text-amber-600 dark:text-amber-400"
          />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-amber-800 dark:text-amber-200">
              Este vehículo ya tiene una cotización entregada.
            </p>
            <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-amber-700 dark:text-amber-300/90">
              <User2 size={12} className="shrink-0" />
              <span>Por {deliveredWarning.author}</span>
              <span>·</span>
              <span>{relativeTime(deliveredWarning.createdAt)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={deliveredWarning.onPreview}
            className="btn btn-secondary btn-sm shrink-0"
          >
            <Eye size={14} />
            Previsualizar
          </button>
        </div>
      )}

      {/* 2 · Título de la cotización + vehículo vinculado */}
      <section>
        <SectionLabel>Título de la cotización</SectionLabel>
        <div className="grid gap-3 sm:grid-cols-2 items-center">
          <QuoteTitleField
            title={title}
            onTitleChange={onTitleChange}
            onCreate={onOpenCreate}
            createTitle="Crear vehículo manualmente"
          />
          {linkedVehicle ? (
            <LinkedVehicleCard
              linkedVehicle={linkedVehicle}
              vehicleIncomplete={vehicleIncomplete}
              scrapingStatus="idle"
              onEditVehicle={onEditVehicle}
              onUnlinkVehicle={onUnlinkVehicle}
            />
          ) : (
            <div className="flex items-center justify-center rounded-lg border border-dashed border-(--color-line) px-3 py-3 text-center text-xs text-(--color-ink-faint)">
              Ningún vehículo vinculado todavía
            </div>
          )}
        </div>
      </section>

      {/* 3 · Importar desde Copart / crear */}
      <section>
        <SectionLabel>Importar desde Copart</SectionLabel>
        <CopartImporter
          onImported={onImported}
          onSelectExisting={onSelectVehicle}
        />
      </section>

      {/* 4 · Elegir un vehículo en subasta */}
      <section>
        <SectionLabel>Vehículos en subasta</SectionLabel>
        <VehiclePickerList
          selectedVehicleId={linkedVehicle?.id}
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
      </section>
    </div>
  )
}
