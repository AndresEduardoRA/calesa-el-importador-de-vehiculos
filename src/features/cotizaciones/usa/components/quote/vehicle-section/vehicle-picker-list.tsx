'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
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
import { QuoteVehicleCard } from './quote-vehicle-card'

const ORDER_OPTIONS = [
  { value: 'cotizacion', label: 'Últ. cotización' },
  { value: 'cierre', label: 'Cierre subasta' },
] as const

/**
 * Lista navegable de vehículos "en subasta" para cotizar (tab Vehículos). Trae
 * datos server-side (`fetchQuoteVehicles`), con buscador integrado, orden
 * (cierre de subasta / última cotización) y paginación. Seleccionar vincula el
 * vehículo; tocar la card abre su detalle.
 */
export function VehiclePickerList({
  selectedVehicleId,
  onSelect,
  onOpenDetail,
}: {
  selectedVehicleId: string | undefined
  onSelect: (vehicle: QuotePickerVehicle) => void
  onOpenDetail: (vehicle: QuotePickerVehicle) => void
}) {
  const [q, setQ] = useState('')
  const [orden, setOrden] = useState<QuoteVehicleOrder>('cotizacion')
  const [page, setPage] = useState(1)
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
    fetchQuoteVehicles({ q, orden, page })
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
  }, [q, orden, page])

  const totalPages = Math.max(1, Math.ceil(total / QUOTE_VEHICLES_PAGE_SIZE))

  return (
    <div className="space-y-3">
      <ListSearch
        value={q}
        onChange={(v) => {
          setQ(v)
          setPage(1)
        }}
        placeholder="Buscar por nombre o lote…"
      />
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

      {!loaded ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-(--color-ink-soft)">
          <Loader2 size={15} className="animate-spin" /> Cargando…
        </div>
      ) : error ? (
        <p className="py-10 text-center text-sm text-(--color-rust)">
          No se pudo cargar la lista.
        </p>
      ) : rows.length === 0 ? (
        <p className="py-10 text-center text-sm text-(--color-ink-faint)">
          No hay vehículos en subasta{q ? ' que coincidan' : ''}.
        </p>
      ) : (
        <div className="space-y-2.5">
          {rows.map((v) => (
            <QuoteVehicleCard
              key={v.id}
              vehicle={v}
              state={stateMap.get(v.current_state_id ?? '')}
              isSelected={v.id === selectedVehicleId}
              onSelect={() => onSelect(v)}
              onOpenDetail={() => onOpenDetail(v)}
            />
          ))}
        </div>
      )}

      <SimplePagination
        page={page}
        totalPages={totalPages}
        onChange={setPage}
      />
    </div>
  )
}
