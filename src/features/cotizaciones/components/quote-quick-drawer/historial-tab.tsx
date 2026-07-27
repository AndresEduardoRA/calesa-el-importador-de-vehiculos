'use client'

import { useEffect, useState } from 'react'
import { Loader2, User2 } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import {
  KIND_LABEL,
  STATUS_CLASS,
  STATUS_LABEL,
} from '@/features/cotizaciones/constants'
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
}: {
  vehicleId: string | null
  vehicleName: string | null
  quoteId: string
  live: boolean
}) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [result, setResult] = useState<{
    items: VehicleQuoteHistoryItem[]
    total: number
  }>({ items: [], total: 0 })
  const [selected, setSelected] = useState<VehicleQuoteHistoryItem | null>(null)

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
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className="w-full rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3 text-left transition-colors hover:border-(--color-copper)"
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
      detail={selected ? <HistoryDetail item={selected} live={live} /> : null}
      onBack={() => setSelected(null)}
    />
  )
}

/** Mini-desglose de una cotización del historial, para compararla con la abierta. */
function HistoryDetail({
  item,
  live,
}: {
  item: VehicleQuoteHistoryItem
  live: boolean
}) {
  const rows: { label: string; value: number | null }[] = [
    { label: 'Remate / precio', value: item.auction },
    { label: 'Valor tabla (FOB/MSRP)', value: item.fob_or_msrp },
    { label: 'CIF', value: item.computed_cif },
    { label: 'Impuestos', value: item.computed_tax_total },
    { label: 'Póliza', value: item.computed_policy },
  ]

  return (
    <div className="space-y-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold">{item.title ?? 'Sin título'}</h3>
          <span
            className={`badge text-[10px] ${STATUS_CLASS[item.status] ?? 'badge'}`}
          >
            {STATUS_LABEL[item.status] ?? item.status}
          </span>
          <span
            className={`badge text-[10px] ${
              item.import_source === 'china' ? 'badge-pine' : 'badge-copper'
            }`}
          >
            {item.import_source === 'china' ? 'China' : 'USA'}
          </span>
        </div>
        <p className="mt-1 text-xs text-(--color-ink-faint)">
          {KIND_LABEL[item.kind] ?? item.kind} · {relativeTime(item.created_at)}
          {item.creator?.full_name ? ` · ${item.creator.full_name}` : ''}
        </p>
        {item.lead?.full_name && (
          <p className="mt-1 flex items-center gap-1 text-xs text-(--color-ink-soft)">
            <User2 size={12} /> {item.lead.full_name}
          </p>
        )}
      </div>

      <div className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3">
        <div className="divide-y divide-(--color-line) text-sm">
          {rows.map((r) => (
            <div
              key={r.label}
              className="flex items-center justify-between gap-2 py-1.5"
            >
              <span>{r.label}</span>
              <span className="font-medium tabular-nums">
                {fmtUsd(r.value ?? 0, live)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-(--color-copper)/30 bg-(--color-copper)/5 p-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <span>Total (paralelo)</span>
          <span className="font-semibold tabular-nums">
            {fmtUsd(item.computed_total_usd_blue ?? 0, live)}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-2">
          <span>Total (oficial)</span>
          <span className="font-semibold tabular-nums">
            {fmtUsd(item.computed_total_usd ?? 0, live)}
          </span>
        </div>
        {item.show_bob !== false && (
          <div className="mt-1 flex items-center justify-between gap-2">
            <span>Total en bolivianos</span>
            <span className="font-semibold tabular-nums">
              {fmtBob(item.computed_total_bob ?? 0, live)}
            </span>
          </div>
        )}
      </div>

      <p className="text-xs text-(--color-ink-faint)">
        Dólar oficial {item.official_dollar.toFixed(2)} · paralelo{' '}
        {item.blue_dollar.toFixed(2)}
      </p>
    </div>
  )
}
