'use client'

import { useEffect } from 'react'
import { useLive } from '@/features/live/components/live-provider'
import { useUrlState } from '@/hooks/use-url-state'
import { markVisited, useVisitedSnapshot } from '@/lib/visited-store'
import { asEnum } from '@/lib/utils'
import {
  toQuoteCardVM,
  type QuoteCardVmContext,
} from '@/features/cotizaciones/lib/quote-card-vm'
import {
  displayDefaultsFor,
  type QuotePresentationSettings,
} from '@/features/configuracion/lib/quote-settings'
import { pairSiblingOf } from '@/features/cotizaciones/lib/quote-pairs'
import type { QuoteDetail } from '@/features/cotizaciones/types'
import type { SoldVehicleInfo } from '@/features/cotizaciones/queries/sold-vehicles'
import type { QuoteChinaAccess } from '@/features/china/types'
import { QuoteCard } from './quote-card'
import { QuoteQuickDrawer } from './quote-quick-drawer'

const USER_ROLES = ['owner', 'admin', 'advisor'] as const

/**
 * Listado de cotizaciones: cards clicables + un único drawer de detalle fuera
 * del map (mismo patrón que `LeadsListClient` y `VehiclesListClient`).
 *
 * Qué cotización está abierta vive en la URL (`?quote=`), así que volver desde
 * el menú —o recargar, o compartir el enlace— reabre el mismo detalle. Si el id
 * ya no está en la página actual (cambió el filtro, se eliminó la cotización)
 * el param se limpia solo: no se hace una segunda consulta para rescatarlo.
 */
export function QuotesListClient({
  quotes,
  pairSiblings,
  quoteCountByVehicle,
  soldByVehicle,
  soldByOfficeVehicle,
  currentUserId,
  currentUserRole,
  displayDefaults,
  favIds,
  advisor,
  chinaAccess,
}: {
  quotes: QuoteDetail[]
  /**
   * La otra mitad de las parejas dealer 20/40 que la página trae con una sola fila (un filtro dejó afuera a la
   * hermana). No se pintan como tarjetas, pero la línea «Pareja · 40 pies: $…» y el drawer las usan: `?quote=` abre
   * también una hermana que no está en la página.
   */
  pairSiblings?: QuoteDetail[] | undefined
  /** Cotizaciones totales por vehículo (el listado colapsa a la más reciente). */
  quoteCountByVehicle?: Map<string, number> | undefined
  /**
   * Vehículos de esta página que ya se vendieron, con la cotización que cerró
   * la venta. Sólo alimenta un aviso: las preventas hermanas no se modifican.
   */
  soldByVehicle?: Map<string, SoldVehicleInfo> | undefined
  soldByOfficeVehicle?: Map<string, SoldVehicleInfo> | undefined
  currentUserId: string
  currentUserRole: string
  /** Default de la app por origen — solo aplica a cotizaciones sin
   * `exchange_mode`/`show_bob` propios. Cada card indexa por su propio
   * `import_source`: el listado mezcla los tres orígenes en una misma grilla. */
  displayDefaults: QuotePresentationSettings
  favIds: string[]
  advisor: { name: string | null; phone: string | null }
  /** Qué ve y qué hace quien mira, en cuanto a las unidades China de una venta (bloque del drawer). */
  chinaAccess?: QuoteChinaAccess | undefined
}) {
  const [selectedId, setSelectedId] = useUrlState('quote', { history: 'push' })
  const live = useLive()

  const favSet = new Set(favIds)
  const { defaults, labels } = displayDefaults

  /** La venta que cerró este vehículo, si no fue esta misma cotización. */
  const soldInfoFor = (qt: QuoteDetail): SoldVehicleInfo | null => {
    const info =
      (qt.vehicle?.id ? soldByVehicle?.get(qt.vehicle.id) : undefined) ??
      (qt.office_vehicle_id
        ? soldByOfficeVehicle?.get(qt.office_vehicle_id)
        : undefined)
    // Si la venta ES esta cotización no hay nada que avisar.
    return info && info.quoteId !== qt.id ? info : null
  }

  // La página más las hermanas hidratadas: de ahí salen la cotización abierta y la otra mitad de cada pareja.
  const pool = pairSiblings?.length ? [...quotes, ...pairSiblings] : quotes
  const selected = selectedId
    ? (pool.find((qt) => qt.id === selectedId) ?? null)
    : null
  const selectedSibling = selected ? pairSiblingOf(selected, pool) : null

  /** Abre una cotización (la tarjeta, o la otra versión de la pareja) y la marca como visitada. */
  const openQuote = (id: string) => {
    markVisited('quote', id)
    setSelectedId(id)
  }

  useEffect(() => {
    if (selectedId && !selected) {
      setSelectedId(null)
    }
  }, [selectedId, selected, setSelectedId])

  const visited = useVisitedSnapshot()
  const lastVisitedAt = visited.lastAt('quote')

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(320px,1fr))] gap-4">
        {quotes.map((qt) => {
          const visitedAt = visited.at('quote', qt.id)
          const sourceDefaults = displayDefaultsFor(defaults, qt.import_source)
          const resolvedExchangeMode =
            qt.exchange_mode ?? sourceDefaults.exchangeMode
          const pairSibling = pairSiblingOf(qt, pool)
          const ctx: QuoteCardVmContext = {
            currentUserId,
            currentUserRole: asEnum(currentUserRole, USER_ROLES) ?? 'advisor',
            status: qt.status,
            live,
            resolvedExchangeMode,
            exchangeLabels: labels,
            isFav: favSet.has(qt.id),
            isLastVisited: visitedAt != null && visitedAt === lastVisitedAt,
            quoteCountForVehicle: qt.vehicle?.id
              ? quoteCountByVehicle?.get(qt.vehicle.id)
              : undefined,
            soldElsewhere: soldInfoFor(qt),
            pairSibling,
          }
          return (
            <QuoteCard
              key={qt.id}
              vm={toQuoteCardVM(qt, ctx)}
              quote={qt}
              resolvedExchangeMode={resolvedExchangeMode}
              showBob={sourceDefaults.showBob}
              exchangeLabels={labels}
              advisor={advisor}
              onOpen={() => openQuote(qt.id)}
              onOpenSibling={openQuote}
              pairSibling={pairSibling}
            />
          )
        })}
      </div>

      <QuoteQuickDrawer
        quote={selected}
        onClose={() => setSelectedId(null)}
        tabParam="qtab"
        historyParam="qhist"
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        // `selected` puede ser null (nada abierto): el origen no importa
        // entonces, así que 'usa' es sólo un placeholder inerte.
        exchangeMode={
          displayDefaultsFor(defaults, selected?.import_source ?? 'usa')
            .exchangeMode
        }
        showBob={
          displayDefaultsFor(defaults, selected?.import_source ?? 'usa').showBob
        }
        advisor={advisor}
        exchangeLabels={labels}
        initialIsFav={selected ? favSet.has(selected.id) : false}
        soldElsewhere={selected ? soldInfoFor(selected) : null}
        chinaAccess={chinaAccess}
        pairSibling={selectedSibling}
        onSelectPair={openQuote}
      />
    </>
  )
}
