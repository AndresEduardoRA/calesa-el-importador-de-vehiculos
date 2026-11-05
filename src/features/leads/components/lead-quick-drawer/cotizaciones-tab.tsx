'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Copy, Loader2, Plus } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { fmtUsd, fmtBob, relativeTime } from '@/lib/utils'
import { withReturnTo } from '@/lib/return-to'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import {
  fetchLeadQuoteHistory,
  LEAD_QUOTE_HISTORY_PAGE_SIZE,
} from '@/features/leads/queries/lead-quote-history.client'
import type { LeadQuoteHistoryItem } from '@/features/leads/queries/lead-quote-history'
import type { LeadSafe } from '@/types/database'
import { STATUS_CLASS, STATUS_LABEL } from '@/features/cotizaciones/constants'
import type { ImportSource } from '@/features/cotizaciones/components/quote-config-header'
import { isImportSource } from '@/lib/import-source'
import { dealerContainerLabel } from '@/features/cotizaciones/lib/quote-pairs'
import { VehiclePhaseLine } from '@/features/logistica/components/shared/vehicle-phase-line'
import { useVehiclePhases } from '@/features/logistica/hooks/use-vehicle-phases'

function newQuoteHref(
  lead: LeadSafe,
  vehicle?: { id: string; name: string; lot: string } | null,
  /** URL del listado con este drawer abierto, para volver al guardar. */
  returnTo?: string,
  /** «Cotizar de nuevo»: el origen de la cotización de la fila, para abrir SU cotizador (una China o una Oficina no
   * caen en el de USA). Una Compra dealer USA lleva además el título y, si la tenía, la ficha del catálogo dealer
   * (sin vehículo de inventario). Sin `origin` («Nueva cotización») no viaja `source` y abre el de USA. */
  origin?: {
    source: ImportSource
    dealer?: { title: string | null; vehicleId: string | null }
  },
) {
  const params = new URLSearchParams({
    lead_id: lead.id,
    lead_name: lead.full_name,
  })
  if (origin !== undefined) {
    params.set('source', origin.source)
    if (origin.dealer?.title) {
      params.set('title', origin.dealer.title)
    }
    if (origin.dealer?.vehicleId) {
      params.set('dealer_vehicle_id', origin.dealer.vehicleId)
    }
  }
  if (vehicle) {
    params.set('vehicle_id', vehicle.id)
    params.set('vehicle_name', vehicle.name)
    params.set('vehicle_lot', vehicle.lot)
  }
  return withReturnTo(`/cotizaciones/nuevo?${params.toString()}`, returnTo)
}

/**
 * Los enlaces de esta pestaña **no cierran el drawer** en su `onClick`. El drawer vive en la URL del listado
 * (`?lead=`) y cerrarlo escribe esa URL con nuqs en un tick posterior, sobre `location.pathname`: ese `pushState`
 * llega a Next como una navegación ajena (`ACTION_RESTORE`) y descarta la del `Link`, que seguía pendiente, así que el
 * clic dejaba a la persona en el listado (`docs/DECISIONES.md`, 2026-11-05; el mismo arreglo que `6274266c` hizo en
 * el drawer de la cotización). La navegación desmonta el listado y el drawer con él; `?lead=` queda en la entrada
 * anterior del historial y el `returnTo` de cada enlace la repite, así que volver reabre el drawer donde estaba.
 */
export function CotizacionesTab({ lead }: { lead: LeadSafe }) {
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [loaded, setLoaded] = useState(false)
  // El drawer vive en la URL (`?lead=`, `?ltab=`), así que volver aquí lo
  // reabre tal cual, con los filtros y la página del listado intactos.
  const returnTo = useCurrentReturnTo()
  const [result, setResult] = useState<{
    items: LeadQuoteHistoryItem[]
    total: number
  }>({ items: [], total: 0 })

  useEffect(() => {
    let canceled = false
    fetchLeadQuoteHistory({ leadId: lead.id, page, q }).then((res) => {
      if (!canceled) {
        setResult(res)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [lead.id, page, q])

  const totalPages = Math.max(
    1,
    Math.ceil(result.total / LEAD_QUOTE_HISTORY_PAGE_SIZE),
  )

  // Una sola lectura por página de resultados, no una por fila.
  const phases = useVehiclePhases(
    result.items.map((quote) =>
      Array.isArray(quote.vehicle)
        ? (quote.vehicle[0]?.id ?? null)
        : (quote.vehicle?.id ?? null),
    ),
  )

  return (
    <div className="space-y-3">
      <Link
        href={newQuoteHref(lead, null, returnTo)}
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
          {result.items.map((quote) => {
            const vehicle = Array.isArray(quote.vehicle)
              ? (quote.vehicle[0] ?? null)
              : quote.vehicle
            const phase = vehicle ? phases.get(vehicle.id) : undefined
            return (
              <div
                key={quote.id}
                className="rounded-lg border border-(--color-line) bg-(--color-surface-2) p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium leading-snug">
                      {quote.title ?? vehicle?.name ?? 'Sin título'}
                      {quote.import_source === 'dealer' &&
                        dealerContainerLabel(quote.dealer_container) && (
                          <span className="ml-1.5 badge text-[10px] tabular-nums">
                            {dealerContainerLabel(quote.dealer_container)}
                          </span>
                        )}
                      {quote.kind === 'final' && (
                        <span className="ml-1.5 badge badge-pine text-[10px]">
                          Final
                        </span>
                      )}
                    </p>
                    {vehicle?.lot && (
                      <p className="text-xs text-(--color-ink-faint)">
                        Lote {vehicle.lot}
                      </p>
                    )}
                    {/* "¿Dónde está mi auto?" sin salir de leads: la fase del
                        vehículo cotizado, con el mismo pill que logística. */}
                    {phase && (
                      <VehiclePhaseLine phase={phase} className="mt-1.5" />
                    )}
                  </div>
                  <span
                    className={`${STATUS_CLASS[quote.status] ?? 'badge'} shrink-0 text-[11px]`}
                  >
                    {STATUS_LABEL[quote.status] ?? quote.status}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold tabular-nums text-(--color-copper)">
                      {fmtUsd(quote.computed_total_usd_blue)}
                    </p>
                    <p className="text-xs text-(--color-ink-faint) tabular-nums">
                      {fmtBob(quote.computed_total_bob)}
                    </p>
                  </div>
                  <Link
                    href={newQuoteHref(
                      lead,
                      vehicle,
                      returnTo,
                      isImportSource(quote.import_source)
                        ? {
                            source: quote.import_source,
                            ...(quote.import_source === 'dealer'
                              ? {
                                  dealer: {
                                    title: quote.title,
                                    vehicleId: quote.dealer_vehicle_id,
                                  },
                                }
                              : {}),
                          }
                        : undefined,
                    )}
                    className="btn btn-ghost btn-sm gap-1 text-xs"
                  >
                    <Copy size={12} /> Cotizar de nuevo
                  </Link>
                </div>
                <p className="mt-1 text-xs text-(--color-ink-faint)">
                  {relativeTime(quote.created_at)}
                </p>
              </div>
            )
          })}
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
