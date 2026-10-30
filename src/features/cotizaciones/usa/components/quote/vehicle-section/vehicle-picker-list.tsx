'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { SegmentedControl } from '@/components/ui/segmented-control'
import {
  fetchQuoteVehicles,
  fetchVehicleStates,
  QUOTE_VEHICLES_PAGE_SIZE,
} from '@/features/cotizaciones/queries/quote-vehicles.client'
import type {
  QuotePickerVehicle,
  QuoteVehicleOrder,
} from '@/features/cotizaciones/types'
import type { VehicleState } from '@/types/database'
import type { LinkedVehicle } from '@/features/cotizaciones/usa/types'
import { QuotePickerListShell } from '@/features/cotizaciones/components/quote-picker-list-shell'
import type { VehicleQuoteLinkHistoryItem } from '@/features/cotizaciones/queries/vehicle-quote-link-history.client'
import { QuoteVehicleCard } from './quote-vehicle-card'
import type { DeliveredWarning } from './types'

const ORDER_OPTIONS = [
  { value: 'cotizacion', label: 'Últ. cotización' },
  { value: 'cierre', label: 'Cierre subasta' },
] as const

/**
 * Lista navegable de vehículos "en subasta" para cotizar (tab Vehículos), en
 * su propia card con header/footer fijos: el orden y el vehículo vinculado
 * viven en el header (fijo, siempre visibles), las filas scrollean en medio
 * y la paginación queda fija en el footer.
 *
 * El vehículo vinculado (si hay uno) se fija SIEMPRE en el header —
 * independiente de filtro/página— con la misma `QuoteVehicleCard` que las
 * filas (mismos datos, resaltado + editar/desvincular/aviso "ya cotizado"
 * como única diferencia), en vez de repetirse también como fila de la lista
 * (se excluye por `id` de las filas normales).
 */
export function VehiclePickerList({
  query,
  linkedVehicle,
  vehicleIncomplete,
  deliveredWarning,
  quoteHistory,
  onPreviewQuote,
  onEditVehicle,
  onUnlinkVehicle,
  onSelect,
  onOpenDetail,
}: {
  query: string
  linkedVehicle: LinkedVehicle | null
  vehicleIncomplete?: boolean | undefined
  deliveredWarning?: DeliveredWarning | null | undefined
  quoteHistory?: VehicleQuoteLinkHistoryItem[] | undefined
  onPreviewQuote?: ((quoteId: string) => void) | undefined
  /** Sin él, la card del vinculado no muestra el lápiz de editar. */
  onEditVehicle?: (() => void) | undefined
  onUnlinkVehicle: () => void
  onSelect: (vehicle: QuotePickerVehicle) => void
  onOpenDetail: (vehicleId: string) => void
}) {
  const [orden, setOrden] = useState<QuoteVehicleOrder>('cotizacion')
  const [page, setPage] = useState(1)
  // Un cambio de búsqueda (prop controlada por VehicleQuickFind) vuelve a página 1.
  const [prevQuery, setPrevQuery] = useState(query)
  if (query !== prevQuery) {
    setPrevQuery(query)
    setPage(1)
  }
  const [rows, setRows] = useState<QuotePickerVehicle[]>([])
  const [total, setTotal] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [states, setStates] = useState<
    Pick<VehicleState, 'id' | 'name' | 'color'>[]
  >([])

  useEffect(() => {
    let active = true
    fetchVehicleStates().then((s) => {
      if (active) {
        setStates(s)
      }
    })
    return () => {
      active = false
    }
  }, [])

  const stateMap = useMemo(
    () => new Map(states.map((s) => [s.id, s])),
    [states],
  )

  useEffect(() => {
    let active = true
    fetchQuoteVehicles({ q: query, orden, page })
      .then((res) => {
        if (!active) {
          return
        }
        setRows(res.rows)
        setTotal(res.total)
        setError(false)
        setLoaded(true)
      })
      .catch(() => {
        if (active) {
          setError(true)
          setLoaded(true)
        }
      })
    return () => {
      active = false
    }
  }, [query, orden, page])

  const totalPages = Math.max(1, Math.ceil(total / QUOTE_VEHICLES_PAGE_SIZE))
  const visibleRows = rows.filter((v) => v.id !== linkedVehicle?.id)
  const linkedVehicleId = linkedVehicle?.id

  return (
    <QuotePickerListShell
      header={
        <>
          <SegmentedControl
            size="sm"
            ariaLabel="Ordenar vehículos"
            options={ORDER_OPTIONS}
            value={orden}
            onChange={(v) => {
              setOrden(v as QuoteVehicleOrder)
              setPage(1)
            }}
          />

          {linkedVehicle && (
            <QuoteVehicleCard
              vehicle={linkedVehicle}
              selected
              vehicleIncomplete={vehicleIncomplete}
              deliveredWarning={deliveredWarning}
              quoteHistory={quoteHistory}
              onPreviewQuote={onPreviewQuote}
              onSelect={() => {}}
              onEditVehicle={onEditVehicle}
              onUnlinkVehicle={onUnlinkVehicle}
              onOpenDetail={
                linkedVehicleId
                  ? () => onOpenDetail(linkedVehicleId)
                  : undefined
              }
            />
          )}
        </>
      }
      footer={
        <SimplePagination
          page={page}
          totalPages={totalPages}
          onChange={setPage}
        />
      }
    >
      {!loaded ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
          <Loader2 size={15} className="animate-spin" /> Cargando…
        </div>
      ) : error ? (
        <p className="py-10 text-center text-sm text-(--color-rust)">
          No se pudo cargar la lista.
        </p>
      ) : visibleRows.length === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-faint)">
          No hay vehículos en subasta{query ? ' que coincidan' : ''}.
        </p>
      ) : (
        <div className="space-y-3">
          {visibleRows.map((v) => (
            <QuoteVehicleCard
              key={v.id}
              vehicle={v}
              state={stateMap.get(v.current_state_id ?? '')}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v.id)}
            />
          ))}
        </div>
      )}
    </QuotePickerListShell>
  )
}
