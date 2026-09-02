'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import type { CatalogCategory } from '@/types/database'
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
  selectedVehicle: CatalogVehicleCard | null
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
  const [q, setQ] = useState('')

  // Si se edita el vinculado mientras se lo está previsualizando, reflejarlo
  // sin salir del detalle. Ajuste en render (mismo patrón que `prevQ` en
  // `CatalogPickerList` y `prevVehicleId` en `ChinaQuickDrawer`), no en un
  // efecto.
  if (
    detailVehicle &&
    selectedVehicle &&
    detailVehicle.id === selectedVehicle.id &&
    detailVehicle !== selectedVehicle
  ) {
    setDetailVehicle(selectedVehicle)
  }

  const list = (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <section className="shrink-0">
        <SectionLabel>Título de la cotización</SectionLabel>
        <QuoteTitleField
          title={title}
          onTitleChange={onTitleChange}
          label="Título"
        />
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>Busca en el catálogo</SectionLabel>
        <div className="flex shrink-0 gap-2">
          <div className="flex-1">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Buscar en el catálogo…"
            />
          </div>
          {canManageCatalog && (
            <button
              type="button"
              onClick={onCreate}
              title="Crear en catálogo"
              aria-label="Crear en catálogo"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
            >
              <Plus size={16} />
            </button>
          )}
        </div>

        <div className="mt-3 min-h-0 flex-1">
          <CatalogPickerList
            categories={categories}
            q={q}
            selectedVehicle={selectedVehicle}
            onSelect={onSelect}
            onOpenDetail={setDetailVehicle}
            onUnlink={onUnlink}
            {...(canManageCatalog ? { onEditSelected } : {})}
            {...(refreshToken != null ? { refreshToken } : {})}
          />
        </div>
      </section>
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
