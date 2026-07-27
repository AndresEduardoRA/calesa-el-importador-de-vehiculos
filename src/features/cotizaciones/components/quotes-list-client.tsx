'use client'

import { useState } from 'react'
import { useLive } from '@/features/live/components/live-provider'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'
import { QuoteCard } from './quote-card'
import { QuoteQuickDrawer } from './quote-quick-drawer'

/**
 * Listado de cotizaciones: cards clicables + un único drawer de detalle fuera
 * del map (mismo patrón que `LeadsListClient` y `VehiclesListClient`).
 */
export function QuotesListClient({
  quotes,
  currentUserId,
  currentUserRole,
  exchangeMode,
  showBob,
  favIds,
  advisor,
}: {
  quotes: QuoteDetail[]
  currentUserId: string
  currentUserRole: string
  /** Default de la app — solo aplica a cotizaciones sin `exchange_mode` propio. */
  exchangeMode: ExchangeMode
  showBob: boolean
  favIds: string[]
  advisor: { name: string | null; phone: string | null }
}) {
  const [selected, setSelected] = useState<QuoteDetail | null>(null)
  const live = useLive()

  const favSet = new Set(favIds)
  const isAdminOrOwner =
    currentUserRole === 'owner' || currentUserRole === 'admin'

  return (
    <>
      <div className="grid gap-3">
        {quotes.map((qt) => (
          <QuoteCard
            key={qt.id}
            quote={qt}
            status={qt.status}
            favCount={qt.favorites_count ?? 0}
            isFav={favSet.has(qt.id)}
            isAdminOrOwner={isAdminOrOwner}
            exchangeMode={qt.exchange_mode ?? exchangeMode}
            live={live}
            onOpen={() => setSelected(qt)}
          />
        ))}
      </div>

      <QuoteQuickDrawer
        quote={selected}
        onClose={() => setSelected(null)}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
        exchangeMode={exchangeMode}
        showBob={showBob}
        advisor={advisor}
        initialIsFav={selected ? favSet.has(selected.id) : false}
      />
    </>
  )
}
