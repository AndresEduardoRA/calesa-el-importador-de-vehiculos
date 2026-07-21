'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Share2,
  User,
} from 'lucide-react'
import { fmtUsd, relativeTime } from '@/lib/utils'
import type {
  ExchangeMode,
  QuoteWithLinks,
} from '@/features/cotizaciones/types'
import type { Vehicle } from '@/types/database'
import {
  fetchVehicleQuotes,
  VEHICLE_QUOTES_PAGE_SIZE,
} from '@/features/vehiculos/queries/vehicle-quotes.client'
import { newQuoteHref } from '../lib/list-helpers'

const STATUS_CLASS: Record<string, string> = {
  active: 'badge',
  reported: 'badge badge-rust',
  hidden: 'badge',
  invalid: 'badge badge-rust',
}
const STATUS_LABEL: Record<string, string> = {
  active: 'Activa',
  reported: 'Reportada',
  hidden: 'Oculta',
  invalid: 'Inválida',
}

export function CotizacionesTab({
  vehicle,
  exchangeMode,
  onShareQuote,
  onClose,
}: {
  vehicle: Vehicle
  exchangeMode: ExchangeMode
  onShareQuote: (q: QuoteWithLinks) => void
  onClose: () => void
}) {
  const [page, setPage] = useState(1)
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{
    items: QuoteWithLinks[]
    total: number
  }>({ items: [], total: 0 })

  useEffect(() => {
    let canceled = false
    fetchVehicleQuotes({ vehicle, page }).then((res) => {
      if (!canceled) {
        setResult(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicle, page])

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / VEHICLE_QUOTES_PAGE_SIZE),
  )

  return (
    <div className="space-y-3">
      <Link
        href={newQuoteHref(vehicle)}
        onClick={onClose}
        className="btn btn-primary btn-sm w-full justify-center gap-1"
      >
        <Plus size={13} /> Nueva cotización
      </Link>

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
          {result.items.map((q) => (
            <div
              key={q.id}
              className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {q.lead?.full_name && (
                    <p className="truncate text-sm font-medium">
                      {q.lead.full_name}
                    </p>
                  )}
                  {(q.creator?.full_name ?? q.creator?.handle) && (
                    <p className="flex items-center gap-1 text-xs text-(--color-ink-faint)">
                      <User size={10} />
                      {q.creator?.full_name ?? q.creator?.handle}
                    </p>
                  )}
                </div>
                <span
                  className={`${STATUS_CLASS[q.status] ?? 'badge'} shrink-0 text-[11px]`}
                >
                  {STATUS_LABEL[q.status] ?? q.status}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-sm font-semibold tabular-nums text-(--color-copper)">
                  {fmtUsd(
                    ((q.exchange_mode ?? exchangeMode) === 'official'
                      ? q.computed_total_usd
                      : q.computed_total_usd_blue) ?? 0,
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-(--color-ink-faint)">
                    {relativeTime(q.created_at)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm gap-1 text-xs"
                    onClick={() => onShareQuote(q)}
                  >
                    <Share2 size={11} /> Compartir
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="btn btn-ghost btn-sm gap-1 text-xs disabled:opacity-40"
          >
            <ChevronLeft size={13} /> Anterior
          </button>
          <span className="text-xs text-(--color-ink-faint)">
            Página {page} de {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="btn btn-ghost btn-sm gap-1 text-xs disabled:opacity-40"
          >
            Siguiente <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  )
}
