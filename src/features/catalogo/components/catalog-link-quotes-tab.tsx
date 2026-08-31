'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Loader2 } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { fmtDate } from '@/lib/dates'
import { fmtUsd } from '@/lib/utils'
import {
  STATUS_CLASS,
  STATUS_LABEL,
  KIND_LABEL,
} from '@/features/cotizaciones/constants'
import {
  fetchQuotesLinkedTo,
  type CatalogLinkQuotesResult,
} from '@/features/catalogo/queries/catalog-link-quotes.client'

/**
 * Cotizaciones enlazadas a un vehículo de catálogo (China u Oficina), en la
 * ficha completa de cada uno. Lista y enlaza — no embebe el detalle de la
 * cotización, a diferencia de `CotizacionesTab` de USA (que sí monta
 * `QuoteMasterDetail`/`QuoteMiniDetail`, pensados para un vehículo de subasta
 * en contexto). Cada fila enlaza a `/cotizaciones?quote={id}`, el mismo
 * patrón que ya usan `moderacion-tab.tsx` y `quote-quick-drawer-body.tsx`.
 */
export function CatalogLinkQuotesTab({
  column,
  linkedId,
  title,
  emptyMessage,
}: {
  column: 'catalog_vehicle_id' | 'office_vehicle_id'
  linkedId: string
  title: string
  emptyMessage: string
}) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [result, setResult] = useState<CatalogLinkQuotesResult | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    fetchQuotesLinkedTo({ column, id: linkedId, page, q })
      .then((res) => {
        if (!active) {
          return
        }
        setResult(res)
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
  }, [column, linkedId, page, q])

  const totalPages = result ? Math.ceil(result.total / 10) : 0

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        <ListSearch
          value={q}
          onChange={(next) => {
            setQ(next)
            setPage(1)
          }}
          placeholder="Buscar por título…"
        />
      </div>

      {!loaded ? (
        <p className="py-8 text-center text-sm text-(--color-ink-faint)">
          <Loader2 size={15} className="mr-1 inline animate-spin" />
          Cargando…
        </p>
      ) : error ? (
        <p className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-sm text-(--color-rust)">
          No se pudieron cargar las cotizaciones.
        </p>
      ) : !result || result.items.length === 0 ? (
        <p className="py-8 text-center text-sm text-(--color-ink-faint)">
          {emptyMessage}
        </p>
      ) : (
        <>
          <div className="divide-y divide-(--color-line)">
            {result.items.map((quote) => (
              <Link
                key={quote.id}
                href={`/cotizaciones?quote=${quote.id}`}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm hover:opacity-80"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1 font-medium">
                    <ExternalLink size={12} className="shrink-0" />
                    <span className="truncate">
                      {quote.title || 'Sin título'}
                    </span>
                  </p>
                  <p className="text-xs text-(--color-ink-faint)">
                    {KIND_LABEL[quote.kind] ?? quote.kind} ·{' '}
                    {quote.creator?.full_name ?? 'Sin autor'} ·{' '}
                    {fmtDate(quote.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className={STATUS_CLASS[quote.status] ?? 'badge'}>
                    {STATUS_LABEL[quote.status] ?? quote.status}
                  </span>
                  <span className="tabular font-semibold">
                    {fmtUsd(quote.computed_total_usd)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          <SimplePagination
            page={page}
            totalPages={totalPages}
            onChange={setPage}
          />
        </>
      )}
    </div>
  )
}
