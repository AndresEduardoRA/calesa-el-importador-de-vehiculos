'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import { ListSearch } from '@/components/ui/list-search'
import { QuoteTitleField } from '@/features/cotizaciones/components/quote-title-field'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import { dealerRowOf } from '@/features/catalogo/lib/dealer-list'
import {
  DEALER_PRICE_CONDITION_LABEL,
  dealerHasBothPrices,
  dealerPriceOptions,
  type DealerPriceCondition,
} from '@/features/catalogo/lib/dealer-prices'
import type {
  DealerVehicleDetail,
  DealerVehicleRow,
} from '@/features/catalogo/types'
import { DealerCatalogPickerList } from './catalog-picker-list'
import { DealerCatalogDetailBody } from './catalog-detail-body'

/** Encabezado de sección dentro del drawer. */
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-(--color-ink-faint)">
      {children}
    </p>
  )
}

/**
 * Drawer «Catálogo dealer» del cotizador (docs/catalogo-dealer.md §4.1): el título
 * libre con el rótulo de siempre, «Vehículo (título)» (así una dealer sin ficha
 * sigue teniendo dónde escribirlo), la búsqueda, el «+» para dueño y admin, la lista
 * con cursor y el detalle maestro-detalle con «Elegir».
 *
 * Una ficha con los dos precios (nuevo y usado, D5) no se elige con un clic en la
 * lista: abre el detalle, que ofrece «Elegir nuevo» y «Elegir usado», y esa
 * condición decide qué precio entra. Con un precio o ninguno, se elige como siempre.
 *
 * Elegir y vincular lo puede todo usuario; crear y editar fichas sólo dueño y admin
 * (`canManageCatalog`, por rol). El asesor no ve ni el «+» ni el ✎.
 */
export function DealerCatalogTab({
  title,
  onTitleChange,
  selectedVehicle,
  linkedVehicleHidden,
  linkedVehicleFailed,
  onSelect,
  onUnlink,
  canManageCatalog,
  onCreate,
  onEditSelected,
  refreshToken,
}: {
  title: string
  onTitleChange: (t: string) => void
  selectedVehicle: DealerVehicleRow | null
  linkedVehicleHidden: boolean
  linkedVehicleFailed: boolean
  onSelect: (v: DealerVehicleRow, condition?: DealerPriceCondition) => void
  onUnlink: () => void
  canManageCatalog: boolean
  onCreate: () => void
  onEditSelected: () => void
  /** Se incrementa tras crear o editar una ficha para volver a pedir la lista. */
  refreshToken?: number | undefined
}) {
  const [q, setQ] = useState('')
  // La ficha que se está mirando en el detalle y, cuando llega, su lectura entera.
  const [detailId, setDetailId] = useState<string | null>(null)
  const [detail, setDetail] = useState<DealerVehicleDetail | null>(null)

  function pick(v: DealerVehicleRow, condition?: DealerPriceCondition) {
    onSelect(v, condition)
    setDetailId(null)
    setDetail(null)
  }

  const loaded = detail && detail.vehicle.id === detailId ? detail : null
  const isSelected = detailId != null && detailId === selectedVehicle?.id
  // Una archivada no se ofrece para elegir (ni se re-elige la que ya está vinculada).
  const canPick = loaded != null && loaded.vehicle.is_active && !isSelected

  const list = (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <section className="shrink-0">
        <SectionLabel>Título de la cotización</SectionLabel>
        <QuoteTitleField
          title={title}
          onTitleChange={onTitleChange}
          label="Vehículo (título)"
          placeholder="Ej.: Toyota RAV4 Hybrid 2024 · dealer de Miami"
        />
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <SectionLabel>Busca en el catálogo dealer</SectionLabel>
        <div className="flex shrink-0 gap-2">
          <div className="flex-1">
            <ListSearch
              value={q}
              onChange={setQ}
              placeholder="Buscar por título, marca, VIN, dealer…"
            />
          </div>
          {canManageCatalog && (
            <button
              type="button"
              onClick={onCreate}
              title="Crear una ficha"
              aria-label="Crear una ficha"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-(--color-line) bg-(--color-surface) text-(--color-ink-soft) transition-colors hover:border-(--color-copper) hover:text-(--color-copper)"
            >
              <Plus size={16} />
            </button>
          )}
        </div>

        <div className="mt-3 min-h-0 flex-1">
          <DealerCatalogPickerList
            q={q}
            selectedVehicle={selectedVehicle}
            linkedVehicleHidden={linkedVehicleHidden}
            linkedVehicleFailed={linkedVehicleFailed}
            // Con los dos precios el asesor elige la condición en el detalle.
            onSelect={(v) =>
              dealerHasBothPrices(v) ? setDetailId(v.id) : pick(v)
            }
            onOpenDetail={(v) => setDetailId(v.id)}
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
        detailId ? (
          <DealerCatalogDetailBody
            // Tras editar la ficha se vuelve a leer: la clave lleva el refresco.
            key={`${detailId}:${refreshToken ?? 0}`}
            vehicleId={detailId}
            onLoaded={setDetail}
          />
        ) : null
      }
      detailFooter={
        detailId ? (
          <div className="flex flex-wrap justify-end gap-2">
            {isSelected ? (
              <span className="badge self-center text-xs">
                Ya está vinculada
              </span>
            ) : (
              <>
                {loaded && !loaded.vehicle.is_active && (
                  <span className="self-center text-xs text-(--color-ink-faint)">
                    Archivada: no se ofrece para elegir.
                  </span>
                )}
                {loaded && dealerHasBothPrices(loaded.vehicle) ? (
                  dealerPriceOptions(loaded.vehicle).map((o) => (
                    <button
                      key={o.condition}
                      type="button"
                      disabled={!canPick}
                      onClick={() => pick(dealerRowOf(loaded), o.condition)}
                      className="btn btn-copper"
                    >
                      Elegir{' '}
                      {DEALER_PRICE_CONDITION_LABEL[o.condition].toLowerCase()}{' '}
                      · {fmtUsd(o.price)}
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    disabled={!canPick}
                    onClick={() => loaded && pick(dealerRowOf(loaded))}
                    className="btn btn-copper"
                  >
                    Elegir
                  </button>
                )}
              </>
            )}
          </div>
        ) : undefined
      }
      onBack={() => {
        setDetailId(null)
        setDetail(null)
      }}
    />
  )
}
