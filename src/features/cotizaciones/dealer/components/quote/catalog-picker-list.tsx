'use client'

import { useEffect, useRef } from 'react'
import { Loader2, Search } from 'lucide-react'
import { QuotePickerListShell } from '@/features/cotizaciones/components/quote-picker-list-shell'
import { useDealerVehicleList } from '@/features/catalogo/hooks/use-dealer-vehicle-list'
import { DEALER_VEHICLES_MIN_SEARCH } from '@/features/catalogo/lib/dealer-vehicle-limits'
import type { DealerVehicleRow } from '@/features/catalogo/types'
import { unavailableLinkedVehicleLabel } from '@/features/cotizaciones/lib/linked-vehicle-placeholder'
import { DealerCatalogCard } from './dealer-catalog-card'

/**
 * El catálogo dealer navegable, fundido en el drawer de elegir. Es la misma lectura
 * que la pestaña Dealer de `/vehiculos` (`useDealerVehicleList`: la RPC con cursor,
 * «Cargar más» y los mismos topes), sólo las **activas**: una ficha archivada no se
 * ofrece para elegir.
 *
 * La ficha vinculada va **fijada arriba** y se saca de las filas de abajo por id (la
 * lista puede mostrar una menos o una más: no se cuentan páginas). Con el vínculo
 * puesto y la lectura vacía, arriba va el rótulo «Vehículo no disponible» con su ✕;
 * si la lectura falló, un aviso que lo dice (no es lo mismo que «no existe»).
 * Buscar pide 3 letras: con 1 o 2 no consulta.
 */
export function DealerCatalogPickerList({
  q,
  selectedVehicle,
  linkedVehicleHidden,
  linkedVehicleFailed,
  onSelect,
  onOpenDetail,
  onEditSelected,
  onUnlink,
  refreshToken = 0,
}: {
  q: string
  selectedVehicle: DealerVehicleRow | null
  linkedVehicleHidden: boolean
  linkedVehicleFailed: boolean
  onSelect: (vehicle: DealerVehicleRow) => void
  onOpenDetail: (vehicle: DealerVehicleRow) => void
  onEditSelected?: (() => void) | undefined
  onUnlink: () => void
  /** Se incrementa desde fuera para volver a pedir la lista (tras crear o editar una ficha). */
  refreshToken?: number
}) {
  const list = useDealerVehicleList({ q, status: 'active' })
  const { refresh } = list
  // El primer valor ya lo pidió el hook al montar: sólo un cambio posterior refresca.
  const lastToken = useRef(refreshToken)
  useEffect(() => {
    if (refreshToken !== lastToken.current) {
      lastToken.current = refreshToken
      refresh()
    }
  }, [refreshToken, refresh])

  const visibleRows = list.rows.filter((v) => v.id !== selectedVehicle?.id)
  const hasHeader =
    selectedVehicle || linkedVehicleHidden || linkedVehicleFailed

  return (
    <QuotePickerListShell
      {...(hasHeader
        ? {
            header: (
              <>
                {selectedVehicle && (
                  <DealerCatalogCard
                    vehicle={selectedVehicle}
                    selected
                    onSelect={() => {}}
                    onOpenDetail={() => onOpenDetail(selectedVehicle)}
                    onEditVehicle={onEditSelected}
                    onUnlinkVehicle={onUnlink}
                  />
                )}
                {!selectedVehicle && linkedVehicleHidden && (
                  <div
                    data-testid="dealer-linked-unavailable"
                    className="flex items-center justify-between gap-3 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-sm"
                  >
                    <span className="font-medium">
                      {unavailableLinkedVehicleLabel(false)}
                    </span>
                    <button
                      type="button"
                      onClick={onUnlink}
                      className="btn btn-ghost btn-sm"
                      title="Desvincular de la ficha"
                      aria-label="Desvincular de la ficha"
                    >
                      Desvincular
                    </button>
                  </div>
                )}
                {!selectedVehicle && linkedVehicleFailed && (
                  <p
                    role="alert"
                    className="rounded-lg border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust-ink)"
                  >
                    No se pudo leer la ficha vinculada. Se conserva el vínculo.
                  </p>
                )}
              </>
            ),
          }
        : {})}
      footer={
        <div className="flex flex-col items-center gap-1.5">
          {list.capReached ? (
            <p
              data-testid="dealer-picker-refine"
              className="text-center text-sm text-(--color-ink-soft)"
            >
              Hay más fichas: afiná la búsqueda.
            </p>
          ) : list.hasMore ? (
            <button
              type="button"
              onClick={() => void list.loadMore()}
              disabled={list.more === 'loading'}
              className="btn btn-secondary btn-sm gap-1.5"
            >
              {list.more === 'loading' && (
                <Loader2 size={14} className="animate-spin" />
              )}
              {list.more === 'error' ? 'Reintentar' : 'Cargar más'}
            </button>
          ) : null}
          {list.more === 'error' && (
            <p role="alert" className="text-xs text-(--color-rust-ink)">
              No se pudieron cargar más fichas.
            </p>
          )}
          <p className="text-xs text-(--color-ink-faint)">
            {list.mode === 'too-short'
              ? `La búsqueda empieza con ${DEALER_VEHICLES_MIN_SEARCH} letras`
              : `${list.rows.length} ${list.rows.length === 1 ? 'ficha' : 'fichas'} a la vista${list.hasMore ? ' · hay más' : ''}`}
          </p>
        </div>
      }
    >
      {list.mode === 'too-short' ? (
        <p className="flex items-center justify-center gap-2 py-10 text-center text-sm text-(--color-ink-soft)">
          <Search size={15} /> Escribí al menos {DEALER_VEHICLES_MIN_SEARCH}{' '}
          letras
        </p>
      ) : list.loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
          <Loader2 size={15} className="animate-spin" /> Cargando…
        </div>
      ) : list.error ? (
        <div
          role="alert"
          data-testid="dealer-picker-error"
          className="flex flex-col items-center gap-3 py-10 text-sm text-(--color-rust-ink)"
        >
          <span>No se pudo cargar el catálogo dealer.</span>
          <button
            type="button"
            onClick={refresh}
            className="btn btn-secondary btn-sm"
          >
            Reintentar
          </button>
        </div>
      ) : visibleRows.length === 0 ? (
        <p
          data-testid="dealer-picker-empty"
          className="py-10 text-center text-sm text-(--color-ink-faint)"
        >
          {list.mode === 'search'
            ? 'Sin coincidencias en el catálogo dealer.'
            : list.rows.length > 0
              ? 'No hay otras fichas en el catálogo dealer.'
              : 'Todavía no hay fichas en el catálogo dealer.'}
        </p>
      ) : (
        <div className="space-y-2.5">
          {visibleRows.map((v) => (
            <DealerCatalogCard
              key={v.id}
              vehicle={v}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v)}
            />
          ))}
        </div>
      )}
    </QuotePickerListShell>
  )
}
