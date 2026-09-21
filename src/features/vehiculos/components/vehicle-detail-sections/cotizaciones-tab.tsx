'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Loader2, MoreVertical, Plus, User } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { useUrlState } from '@/hooks/use-url-state'
import { useLive } from '@/features/live/components/live-provider'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import { QuoteMiniDetail } from '@/features/cotizaciones/components/quote-mini-detail'
import { QuoteItemActionsPanel } from '@/features/cotizaciones/components/quote-item-actions-panel'
import { fmtUsd, relativeTime } from '@/lib/utils'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
  usdEquivalentAtRate,
} from '@/features/configuracion/lib/quote-settings'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import {
  fetchVehicleQuotes,
  VEHICLE_QUOTES_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicle-quotes.client'
import { newQuoteHref } from '@/features/vehiculos/components/vehicle-list/lib/list-helpers'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { STATUS_CLASS, STATUS_LABEL } from '@/features/cotizaciones/constants'

export function CotizacionesTab({
  vehicle,
  exchangeMode,
  onClose,
  urlParam,
  currentUserId,
  currentUserRole,
  advisor,
}: {
  vehicle: Vehicle
  exchangeMode: ExchangeMode
  onClose?: () => void
  /** Param donde guardar la cotización expandida; sin él, estado local. */
  urlParam?: string | undefined
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  advisor?: { name: string | null; phone: string | null } | null | undefined
}) {
  const live = useLive()
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{
    items: QuoteWithLinks[]
    total: number
  }>({ items: [], total: 0 })
  // Se guarda el id (no el objeto) para que sobreviva a un refresh.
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
    let canceled = false
    fetchVehicleQuotes({ vehicle, page, q }).then((res) => {
      if (!canceled) {
        setResult(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicle, page, q])

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / VEHICLE_QUOTES_PAGE_SIZE),
  )

  // Sirve tanto al detalle (`/vehiculos/{id}?vtab=`) como al drawer del
  // listado (`/vehiculos?vehiculo=`): cada uno vuelve a su propia URL.
  const returnTo = useCurrentReturnTo()

  const list = (
    <div className="space-y-3">
      <Link
        href={newQuoteHref(vehicle, returnTo)}
        {...(onClose ? { onClick: onClose } : {})}
        className="btn btn-primary btn-sm w-full justify-center gap-1"
      >
        <Plus size={13} /> Nueva cotización
      </Link>

      <ListSearch
        value={q}
        onChange={(next) => {
          setPage(1)
          setQ(next)
        }}
        placeholder="Buscar por título…"
      />

      {!loaded ? (
        <div className="flex justify-center py-6">
          <Loader2
            size={18}
            className="animate-spin text-(--color-ink-faint)"
          />
        </div>
      ) : result.items.length === 0 ? (
        <p className="py-4 text-center text-sm italic text-(--color-ink-faint)">
          Sin cotizaciones.
        </p>
      ) : (
        <div className="space-y-2">
          {result.items.map((quote) => (
            <div
              key={quote.id}
              className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 transition-colors hover:border-(--color-copper)"
            >
              {/* El item completo expande el desglose; el overflow de
                  acciones queda fuera del botón para no anidar controles. */}
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedId(quote.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {quote.lead?.full_name && (
                        <p className="truncate text-sm font-medium">
                          {quote.lead.full_name}
                        </p>
                      )}
                      {(quote.creator?.full_name ?? quote.creator?.handle) && (
                        <p className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
                          <User size={10} />
                          {quote.creator?.full_name ?? quote.creator?.handle}
                        </p>
                      )}
                    </div>
                    <span
                      className={`${STATUS_CLASS[quote.status] ?? 'badge'} shrink-0 text-[11px]`}
                    >
                      {STATUS_LABEL[quote.status] ?? quote.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold tabular-nums text-(--color-copper)">
                      {fmtUsd(
                        rateForMode(
                          quote.exchange_mode ?? exchangeMode,
                          {
                            official: quote.computed_total_usd,
                            parallel: quote.computed_total_usd_blue,
                            customs: usdEquivalentAtRate(
                              quote.computed_total_bob ?? 0,
                              quote.customs_dollar,
                            ),
                          },
                          FALLBACK_QUOTE_EXCHANGE_LABELS,
                        ).rate ?? 0,
                        live,
                      )}
                    </span>
                    <span className="text-xs text-(--color-ink-faint)">
                      {relativeTime(quote.created_at)}
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setExpandedId((cur) => (cur === quote.id ? null : quote.id))
                  }
                  title="Más acciones"
                  aria-label="Más acciones"
                  className="btn btn-ghost btn-icon shrink-0"
                >
                  <MoreVertical size={15} />
                </button>
              </div>

              {expandedId === quote.id && (
                <div className="mt-2 border-t border-(--color-line) pt-2">
                  <QuoteItemActionsPanel
                    quoteId={quote.id}
                    currentUserId={currentUserId}
                    currentUserRole={currentUserRole}
                    exchangeMode={exchangeMode}
                    advisor={advisor}
                    onDeleted={() => removeItem(quote.id)}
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
            exchangeMode={exchangeMode}
            advisor={advisor}
            onDeleted={() => removeItem(selected.id)}
          />
        ) : undefined
      }
      onBack={() => setSelectedId(null)}
    />
  )
}
