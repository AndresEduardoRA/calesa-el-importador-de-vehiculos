'use client'

import { useState } from 'react'
import { Pencil, X } from 'lucide-react'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import type { CatalogCategory, CatalogVehicle } from '@/types/database'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { CatalogPickerList } from './catalog-picker-list'
import { CatalogDetailBody } from './catalog-detail-body'

/** Encabezado de sección dentro del modal de vehículo. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-faint)">
      {children}
    </p>
  )
}

/**
 * Tab Catálogo (China) = título + lista navegable inline + detalle
 * maestro-detalle. Reemplaza al antiguo modal "examinar catálogo".
 *
 * La lista pagina server-side (ver `CatalogPickerList`): esta tab ya no recibe
 * el catálogo completo por props. El vehículo vinculado vive fuera de la lista,
 * así que sigue visible en cualquier página/filtro.
 */
export function CatalogTab({
  title,
  onTitleChange,
  categories,
  selectedVehicle,
  onSelect,
  onUnlink,
  canManageCatalog,
  onCreate,
  onEditSelected,
  refreshToken,
}: {
  title: string
  onTitleChange: (t: string) => void
  categories: CatalogCategory[]
  selectedVehicle: CatalogVehicle | null
  onSelect: (v: CatalogVehicleCard) => void
  onUnlink: () => void
  canManageCatalog: boolean
  onCreate: () => void
  onEditSelected: () => void
  /** Se incrementa tras crear/editar un ítem para refrescar la página actual. */
  refreshToken?: number | undefined
}) {
  const [detailVehicle, setDetailVehicle] = useState<CatalogVehicleCard | null>(
    null,
  )

  const list = (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <section className="shrink-0">
        <SectionLabel>Título de la cotización</SectionLabel>
        <QuoteTitleField
          title={title}
          onTitleChange={onTitleChange}
          label="Título"
          {...(canManageCatalog
            ? { onCreate, createTitle: 'Crear en catálogo' }
            : {})}
        />
      </section>

      {selectedVehicle && (
        <div className="flex shrink-0 items-center gap-2 rounded-lg border border-(--color-line) p-2.5">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">
              {selectedVehicle.description}
            </p>
            <p className="truncate text-xs text-(--color-ink-faint)">
              Vinculado al catálogo · el título y la compra son editables.
            </p>
          </div>
          {canManageCatalog && (
            <button
              type="button"
              onClick={onEditSelected}
              className="btn btn-ghost btn-sm"
              title="Editar ítem del catálogo"
            >
              <Pencil size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onUnlink}
            className="btn btn-ghost btn-sm"
            title="Desvincular del catálogo"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="min-h-0 flex-1">
        <CatalogPickerList
          categories={categories}
          selectedId={selectedVehicle?.id}
          onSelect={onSelect}
          onOpenDetail={setDetailVehicle}
          {...(refreshToken != null ? { refreshToken } : {})}
        />
      </div>
    </div>
  )

  return (
    <QuoteMasterDetail
      list={list}
      detail={
        detailVehicle ? <CatalogDetailBody vehicle={detailVehicle} /> : null
      }
      onBack={() => setDetailVehicle(null)}
    />
  )
}
