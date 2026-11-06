'use client'

import { useEffect, useRef, useState } from 'react'
import { Car, ChevronRight, FileText, Loader2, UserRound } from 'lucide-react'
import { useUrlState } from '@/hooks/use-url-state'
import { PhotoSwipeViewer } from '@/components/ui/photo-swipe-viewer'
import { SimplePagination } from '@/components/ui/simple-pagination'
import { QuoteMasterDetail } from '@/features/cotizaciones/components/quote-master-detail'
import {
  IMPORT_SOURCE_BADGE,
  IMPORT_SOURCE_LABEL,
} from '@/features/cotizaciones/constants'
import { fetchVehicleFull } from '@/features/cotizaciones/queries/quote-detail.client'
import { fetchLeadFull } from '@/features/leads/queries/lead-detail.client'
import { VehicleQuickDrawerBody } from '@/features/vehiculos/components/vehicle-list/vehicle-quick-drawer'
import {
  fetchVehicleQuotes,
  VEHICLE_QUOTES_PAGE_SIZE,
  type VehicleQuotesResult,
} from '@/features/vehiculos/queries/vehicle-quotes.client'
import { fmtUsd, relativeTime } from '@/lib/utils'
import type { LeadSafe, Vehicle } from '@/types/database'
import type { LogisticsDrawerContext } from '../../queries/logistics-drawer-context'
import { useDrawerOpen } from './drawer-open-context'
import { LogisticsLeadView } from './relations/lead-view'
import { LogisticsQuoteView } from './relations/quote-view'

const EMPTY_QUOTES: VehicleQuotesResult = { items: [], total: 0 }

/** Prefijo de `?rel` para una cotización — el resto de los valores son fijos. */
const QUOTE_PREFIX = 'q:'

function RelationCard({
  icon,
  label,
  value,
  hint,
  onOpen,
}: {
  icon: React.ReactNode
  label: string
  value: string
  hint?: string | undefined
  onOpen: (() => void) | null
}) {
  const inner = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="text-(--color-copper)">{icon}</span>
        <span className="min-w-0">
          <span className="block text-xs text-(--color-ink-faint)">
            {label}
          </span>
          <span className="block truncate text-sm font-medium">{value}</span>
        </span>
      </span>
      {onOpen ? (
        <ChevronRight size={15} className="shrink-0 text-(--color-ink-faint)" />
      ) : (
        <span className="shrink-0 text-xs text-(--color-ink-faint)">
          {hint}
        </span>
      )}
    </>
  )

  if (!onOpen) {
    return (
      <div className="card flex items-center justify-between gap-3 p-3">
        {inner}
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="card flex w-full items-center justify-between gap-3 p-3 text-left hover:border-(--color-line-strong)"
    >
      {inner}
    </button>
  )
}

/**
 * Todo lo que cuelga del vehículo fuera de logística: su ficha comercial, su
 * cliente y sus cotizaciones.
 *
 * **Nada de esto abre un drawer nuevo.** Cada sub-vista reemplaza el contenido
 * in-place con `QuoteMasterDetail` y su botón "Volver", que es la regla escrita
 * del repo: `Drawer` no tiene pila de z-index ni foco anidado, así que apilar
 * uno sobre otro rompería Escape y el foco de los dos.
 *
 * Nació como la tab «Relaciones» del drawer operativo y se mudó acá en G11,
 * cuando ese drawer se retiró: su único consumidor es la sección Relaciones de
 * la página del vehículo (§B.4). Ya no recibe `onCloseDrawer`: los cuerpos de
 * los drawers rápidos no tienen `onClose`.
 *
 * Un solo `fetchVehicleFull` alimenta tres cosas: la ficha (`Vehicle` completo),
 * el `current_lead_id` del que sale el cliente, y el parámetro que
 * `fetchVehicleQuotes` exige para reinyectar el vehículo en cada cotización.
 */
export function VehicleRelationsTab({
  vehicleId,
  context,
  relParam,
  vehicleTabParam,
  vehicleQuoteParam,
  leadTabParam,
  quoteTabParam,
  quoteHistoryParam,
}: {
  vehicleId: string
  context: LogisticsDrawerContext
  /** Param de la URL con la sub-vista abierta; sin él, estado local. */
  relParam?: string | undefined
  vehicleTabParam?: string | undefined
  vehicleQuoteParam?: string | undefined
  leadTabParam?: string | undefined
  quoteTabParam?: string | undefined
  quoteHistoryParam?: string | undefined
}) {
  const [rel, setRel] = useUrlState(relParam ?? null, { history: 'push' })

  // Cerrar el cajón (X, Escape o fondo) suelta la sub-vista: sin `?rel=` en la URL y, al reabrir, la lista. Con
  // `replace`: la entrada de historial que abrió la sub-vista pasa a ser la de la ficha sola, y Atrás no vuelve a
  // ella con el cajón cerrado. «Volver», en cambio, sigue siendo `push`.
  const drawerOpen = useDrawerOpen()
  useEffect(() => {
    if (!drawerOpen && rel !== null) {
      setRel(null, { history: 'replace' })
    }
  }, [drawerOpen, rel, setRel])
  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [lead, setLead] = useState<LeadSafe | null>(null)
  const [quotes, setQuotes] = useState<VehicleQuotesResult>(EMPTY_QUOTES)
  const [page, setPage] = useState(1)
  const [photoSwipe, setPhotoSwipe] = useState<string[] | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let canceled = false
    fetchVehicleFull(vehicleId).then((v) => {
      if (!canceled) {
        setVehicle(v)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicleId])

  // El nombre del cliente para la tarjeta; el mismo `lead` baja después a
  // `LogisticsLeadView`, así que no se paga dos veces.
  const leadId = vehicle?.current_lead_id ?? null
  useEffect(() => {
    if (!leadId) {
      return
    }
    let canceled = false
    fetchLeadFull(leadId).then((l) => {
      if (!canceled) {
        setLead(l)
      }
    })
    return () => {
      canceled = true
    }
  }, [leadId])

  useEffect(() => {
    if (!vehicle) {
      return
    }
    let canceled = false
    fetchVehicleQuotes({ vehicle, page }).then((r) => {
      if (!canceled) {
        setQuotes(r)
      }
    })
    return () => {
      canceled = true
    }
  }, [vehicle, page])

  // Al reemplazar el contenido, el foco se queda en un nodo que acaba de
  // desmontarse y Tab arrancaría desde el principio del documento. Mover el
  // foco al contenedor deja "Volver" como el siguiente tabulable, que es donde
  // el usuario espera estar. No dispara en el montaje (ni con un deep link a
  // una sub-vista) para no robarle el foco al botón de la tab.
  const prevRelRef = useRef(rel)
  useEffect(() => {
    if (prevRelRef.current !== rel) {
      prevRelRef.current = rel
      containerRef.current?.focus()
    }
  }, [rel])

  const totalPages = Math.max(
    1,
    Math.ceil(quotes.total / VEHICLE_QUOTES_PAGE_SIZE),
  )

  const master = (
    <div className="space-y-4">
      <div className="space-y-2">
        <RelationCard
          icon={<Car size={15} />}
          label="Ficha comercial"
          value={vehicle ? vehicle.name : 'Cargando…'}
          onOpen={vehicle ? () => setRel('vehiculo') : null}
        />
        <RelationCard
          icon={<UserRound size={15} />}
          label="Cliente"
          value={lead ? lead.full_name : 'Sin cliente asignado'}
          hint="—"
          onOpen={lead ? () => setRel('lead') : null}
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Cotizaciones del vehículo</h3>
          {quotes.total > 0 && (
            <span className="text-xs text-(--color-ink-faint)">
              {quotes.total}
            </span>
          )}
        </div>

        {!vehicle ? (
          <div className="flex justify-center py-6">
            <Loader2
              size={18}
              className="animate-spin text-(--color-ink-faint)"
            />
          </div>
        ) : quotes.items.length === 0 ? (
          <p className="py-2 text-sm text-(--color-ink-faint)">
            Este vehículo no tiene cotizaciones. Las del cliente —incluidas las
            de China y Oficina, que no se ligan al inventario— están en su
            ficha.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-(--color-line)">
              {quotes.items.map((quote) => (
                <li key={quote.id}>
                  <button
                    type="button"
                    onClick={() => setRel(`${QUOTE_PREFIX}${quote.id}`)}
                    className="flex w-full items-center justify-between gap-3 py-2 text-left"
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <FileText
                          size={13}
                          className="shrink-0 text-(--color-ink-faint)"
                        />
                        <span className="truncate text-sm font-medium">
                          {quote.title ?? quote.vehicle?.name ?? 'Cotización'}
                        </span>
                        <span
                          className={
                            IMPORT_SOURCE_BADGE[quote.import_source] ?? 'badge'
                          }
                        >
                          {IMPORT_SOURCE_LABEL[quote.import_source] ??
                            quote.import_source}
                        </span>
                      </span>
                      <span className="mt-0.5 block text-xs text-(--color-ink-faint)">
                        {relativeTime(quote.created_at)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-medium">
                      {fmtUsd(quote.computed_total_usd)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <SimplePagination
              page={page}
              totalPages={totalPages}
              onChange={setPage}
            />
          </>
        )}
      </div>
    </div>
  )

  // Con un deep link a una sub-vista el dato todavía no llegó: sin este
  // loader el maestro parpadea un instante antes de ser reemplazado.
  const subviewLoader = (
    <div className="flex justify-center py-10">
      <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
    </div>
  )

  let detail: React.ReactNode = null
  if (rel === 'vehiculo') {
    detail = !vehicle ? (
      subviewLoader
    ) : (
      <VehicleQuickDrawerBody
        vehicle={vehicle}
        creatorName={undefined}
        exchangeMode={context.exchangeMode}
        onOpenPhotos={(images) => setPhotoSwipe(images)}
        currentUserId={context.currentUserId ?? undefined}
        currentUserRole={context.role}
        {...(vehicleTabParam ? { tabParam: vehicleTabParam } : {})}
        {...(vehicleQuoteParam ? { quoteParam: vehicleQuoteParam } : {})}
      />
    )
  } else if (rel === 'lead') {
    detail = !lead ? (
      subviewLoader
    ) : (
      <LogisticsLeadView
        lead={lead}
        isAdmin={context.isAdmin}
        currentProfileId={context.currentUserId ?? ''}
        {...(leadTabParam ? { tabParam: leadTabParam } : {})}
      />
    )
  } else if (rel?.startsWith(QUOTE_PREFIX)) {
    detail = (
      <LogisticsQuoteView
        quoteId={rel.slice(QUOTE_PREFIX.length)}
        exchangeMode={context.exchangeMode}
        currentUserId={context.currentUserId ?? undefined}
        currentUserRole={context.role}
        onDeleted={() => setRel(null)}
        {...(quoteTabParam ? { tabParam: quoteTabParam } : {})}
        {...(quoteHistoryParam ? { historyParam: quoteHistoryParam } : {})}
      />
    )
  }

  return (
    <>
      <div ref={containerRef} tabIndex={-1} className="outline-none">
        <QuoteMasterDetail
          list={master}
          detail={detail}
          onBack={() => setRel(null)}
        />
      </div>

      {photoSwipe && (
        <PhotoSwipeViewer
          images={photoSwipe}
          index={0}
          onClose={() => setPhotoSwipe(null)}
        />
      )}
    </>
  )
}
