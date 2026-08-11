'use client'

import { useEffect, useState } from 'react'
import { Loader2, MoreVertical } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { useUrlState } from '@/hooks/use-url-state'
import { fmtUsd, relativeTime } from '@/lib/utils'
import { QuoteMiniDetail } from '@/features/cotizaciones/components/quote-mini-detail'
import { QuoteItemActionsPanel } from '@/features/cotizaciones/components/quote-item-actions-panel'
import { STATUS_CLASS, STATUS_LABEL } from '@/features/cotizaciones/constants'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import {
  fetchVehicleQuoteHistory,
  VEHICLE_QUOTE_HISTORY_PAGE_SIZE,
  type VehicleQuoteHistoryItem,
} from '@/features/cotizaciones/queries/vehicle-quote-history.client'

/**
 * Otras cotizaciones hechas al mismo vehículo. Al elegir una, el detalle
 * reemplaza la lista in-place (`QuoteMasterDetail`) — nunca un drawer anidado.
 */
export function HistorialTab({
  vehicleId,
  vehicleName,
  quoteId,
  live,
  urlParam,
  currentUserId,
  currentUserRole,
  advisor,
}: {
  vehicleId: string | null
  vehicleName: string | null
  quoteId: string
  live: boolean
  /** Param donde guardar la cotización expandida; sin él, estado local. */
  urlParam?: string | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{
    items: VehicleQuoteHistoryItem[]
    total: number
  }>({ items: [], total: 0 })
  // Se guarda el id (no el objeto) para que sobreviva a un refresh: el item se
  // resuelve contra la página ya cargada.
  const [selectedId, setSelectedId] = useUrlState(urlParam ?? null)
  const selected = selectedId
    ? (result.items.find((item) => item.id === selectedId) ?? null)
    : null
  // Acciones expandidas de un item de la lista (no del seleccionado/detalle).
  const [expandedId, setExpandedId] = useState<string | null>(null)

  function removeItem(id: string) {
    setResult((prev) => ({
      items: prev.items.filter((item) => item.id !== id),
      total: Math.max(0, prev.total - 1),
    }))
    if (selectedId === id) {
      setSelectedId(null)
    }
    if (expandedId === id) {
      setExpandedId(null)
    }
  }

  useEffect(() => {
    // Sin vehículo vinculado no hay nada que traer; el render sale antes.
    if (!vehicleId) {
      return
    }
    let canceled = false
    fetchVehicleQuoteHistory({
      vehicleId,
      excludeQuoteId: quoteId,
      page,
      q,
    }).then((res) => {
      if (!canceled) {
        setResult(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicleId, quoteId, page, q])

  if (!vehicleId) {
    return (
      <p className="text-sm text-(--color-ink-faint) italic">
        Esta cotización no tiene un vehículo vinculado, así que no hay historial
        que mostrar.
      </p>
    )
  }

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / VEHICLE_QUOTE_HISTORY_PAGE_SIZE),
  )

  const list = (
    <div className="space-y-3">
      <p className="text-xs text-(--color-ink-faint)">
        Otras cotizaciones de {vehicleName ?? 'este vehículo'}.
      </p>

      <ListSearch
        value={q}
        onChange={(next) => {
          setPage(1)
          setQ(next)
        }}
        placeholder="Buscar por título…"
      />

      {!loaded ? (
        <Loader2 size={16} className="animate-spin text-(--color-ink-faint)" />
      ) : result.items.length === 0 ? (
        <p className="text-sm text-(--color-ink-faint) italic">
          {q
            ? 'Sin cotizaciones que coincidan con la búsqueda.'
            : 'Sin otras cotizaciones para este vehículo.'}
        </p>
      ) : (
        <div className="space-y-2">
          {result.items.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 transition-colors hover:border-(--color-copper)"
            >
              {/* El item completo expande el desglose; el overflow de
                  acciones queda fuera del botón para no anidar controles. */}
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {item.title ?? 'Sin título'}
                      </p>
                      <p className="mt-0.5 text-xs text-(--color-ink-faint)">
                        {relativeTime(item.created_at)}
                        {item.creator?.full_name
                          ? ` · ${item.creator.full_name}`
                          : ''}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold tabular-nums">
                        {fmtUsd(item.computed_total_usd_blue ?? 0, live)}
                      </p>
                      <span
                        className={`badge mt-0.5 text-[10px] ${
                          STATUS_CLASS[item.status] ?? 'badge'
                        }`}
                      >
                        {STATUS_LABEL[item.status] ?? item.status}
                      </span>
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId((cur) => (cur === item.id ? null : item.id))
                  }
                  title="Más acciones"
                  aria-label="Más acciones"
                  className="btn btn-ghost btn-icon shrink-0"
                >
                  <MoreVertical size={15} />
                </button>
              </div>

              {expandedId === item.id && (
                <div className="mt-2 border-t border-(--color-line) pt-2">
                  <QuoteItemActionsPanel
                    quoteId={item.id}
                    currentUserId={currentUserId}
                    currentUserRole={currentUserRole}
                    advisor={advisor}
                    onDeleted={() => removeItem(item.id)}
                  />
                </div>
              )}
            </div>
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

  return (
    <QuoteMasterDetail
      list={list}
      detail={
        selected ? <QuoteMiniDetail quote={selected} live={live} /> : null
      }
      detailFooter={
        selected ? (
          <QuoteItemActionsPanel
            key={selected.id}
            quoteId={selected.id}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            advisor={advisor}
            onDeleted={() => removeItem(selected.id)}
          />
        ) : undefined
      }
      onBack={() => setSelectedId(null)}
    />
  )
}
