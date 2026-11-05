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
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import {
  FALLBACK_QUOTE_EXCHANGE_LABELS,
  rateForMode,
} from '@/features/configuracion/lib/quote-settings'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import {
  fetchQuotesByLink,
  VEHICLE_QUOTES_PAGE_SIZE,
  type QuoteLink,
} from '@/features/vehiculos/queries/vehicle-quotes.client'
import { newQuoteHref } from '@/features/vehiculos/components/vehicle-list/lib/list-helpers'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { STATUS_CLASS, STATUS_LABEL } from '@/features/cotizaciones/constants'

/**
 * Las cotizaciones de un vehículo, con su detalle en la misma pestaña. Sirve a
 * los cuatro orígenes: la ficha de USA, el drawer del inventario y las fichas de
 * catálogo China, Oficina y dealer (que la componen desde sus páginas y su drawer, ver
 * `catalogo/README.md`). Lo único que cambia entre ellos es `link`, la columna
 * de `quotes` por la que se filtra (`fetchQuotesByLink`).
 *
 * En la ficha dealer una pareja 20/40 pies son dos cotizaciones **juntas** (`fetchQuotesByLink`
 * no la parte entre dos páginas) y cada fila dice su contenedor.
 */
export function CotizacionesTab({
  link,
  exchangeMode,
  urlParam,
  currentUserId,
  currentUserRole,
  advisor,
  title,
  emptyMessage = 'Sin cotizaciones.',
}: {
  /** Por qué columna se filtran las cotizaciones: `vehicle_id` (USA), la del catálogo o la ficha dealer. */
  link: QuoteLink
  exchangeMode: ExchangeMode
  /** Encabezado opcional sobre la lista (las fichas de catálogo lo ponen). */
  title?: string | undefined
  /** Qué decir cuando el vehículo no tiene cotizaciones. */
  emptyMessage?: string | undefined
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
  const [failed, setFailed] = useState(false)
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

  // `link` suele llegar como un literal nuevo en cada render del padre: el efecto
  // depende de sus piezas, no del objeto, para no volver a pedir en cada uno.
  const linkColumn = link.column
  const linkId = link.column === 'vehicle_id' ? link.vehicle.id : link.id
  const usaVehicle = link.column === 'vehicle_id' ? link.vehicle : null
  useEffect(() => {
    let canceled = false
    const resolved: QuoteLink = usaVehicle
      ? { column: 'vehicle_id', vehicle: usaVehicle }
      : {
          column: linkColumn as Exclude<QuoteLink['column'], 'vehicle_id'>,
          id: linkId,
        }
    fetchQuotesByLink({ link: resolved, page, q })
      .then((res) => {
        if (!canceled) {
          setResult(res)
          setFailed(false)
          setLoaded(true)
        }
      })
      .catch(() => {
        if (!canceled) {
          setFailed(true)
          setLoaded(true)
        }
      })
    return () => {
      canceled = true
    }
  }, [linkColumn, linkId, usaVehicle, page, q])

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / VEHICLE_QUOTES_PAGE_SIZE),
  )

  // Sirve tanto al detalle (`/vehiculos/{id}?vtab=`) como al drawer del
  // listado (`/vehiculos?vehiculo=`): cada uno vuelve a su propia URL.
  const returnTo = useCurrentReturnTo()

  const list = (
    <div className="space-y-3">
      {title && <h3 className="font-semibold">{title}</h3>}

      {/* «Nueva cotización» con el vehículo de subasta ya cargado. Las fichas
          de catálogo lo tienen en su cabecera (`quoteReady`). */}
      {link.column === 'vehicle_id' && (
        // Sin `onClick` que cierre el drawer: el de `/vehiculos` vive en `?vehiculo=` y cerrarlo escribe esa URL con
        // nuqs en un tick posterior, que pisa la navegación pendiente del `Link` (`docs/DECISIONES.md`, 2026-11-05).
        // La navegación desmonta el drawer sola y `?vehiculo=` queda en la entrada anterior del historial.
        <Link
          href={newQuoteHref(link.vehicle, returnTo)}
          className="btn btn-primary btn-sm w-full justify-center gap-1"
        >
          <Plus size={13} /> Nueva cotización
        </Link>
      )}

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
      ) : failed ? (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          No se pudieron cargar las cotizaciones.
        </p>
      ) : result.items.length === 0 ? (
        <p className="py-4 text-center text-sm italic text-(--color-ink-faint)">
          {emptyMessage}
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
                      {quote.import_source === 'dealer' &&
                        dealerContainerLabel(quote.dealer_container) && (
                          <span className="badge mb-0.5 inline-block text-[11px]">
                            {dealerContainerLabel(quote.dealer_container)}
                          </span>
                        )}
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
