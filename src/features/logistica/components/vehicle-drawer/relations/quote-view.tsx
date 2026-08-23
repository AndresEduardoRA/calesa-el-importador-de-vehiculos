'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { QuoteQuickDrawerBody } from '@/features/cotizaciones/components/quote-quick-drawer'
import { fetchQuoteDetailById } from '@/features/cotizaciones/queries/quote-detail.client'
import type { ExchangeMode, QuoteDetail } from '@/features/cotizaciones/types'

/**
 * Una cotización dentro del drawer de logística.
 *
 * **No bifurca por origen, y es a propósito.** `quotes` es una sola tabla e
 * `import_source` una columna, así que `fetchQuoteDetailById` es una sola
 * consulta sin ramas y `QuoteDetail` es un producto plano, no una unión
 * discriminada. El render sí cambia entre USA, China y Oficina, pero eso ya lo
 * resuelve `QuoteQuickDrawerBody` por dentro (elige el builder de tasación, los
 * params de "cotizar de nuevo" y la tarjeta de exportación). Montarlo verbatim
 * es lo que garantiza que los tres orígenes se comporten igual acá: hay un solo
 * camino, no tres.
 *
 * Se trae por id en vez de resolverse contra la lista ya cargada para que el
 * deep link `?rel=q:<id>` abra cualquier cotización, incluida una que no sea
 * del vehículo.
 */
export function LogisticsQuoteView({
  quoteId,
  exchangeMode,
  currentUserId,
  currentUserRole,
  onDeleted,
  tabParam,
  historyParam,
}: {
  quoteId: string
  exchangeMode: ExchangeMode
  currentUserId?: string | undefined
  currentUserRole?: string | undefined
  /** La cotización se eliminó desde el propio cuerpo: volver al maestro. */
  onDeleted: () => void
  tabParam?: string | undefined
  historyParam?: string | undefined
}) {
  const [quote, setQuote] = useState<QuoteDetail | null>(null)

  useEffect(() => {
    let canceled = false
    fetchQuoteDetailById(quoteId).then((q) => {
      if (!canceled) {
        setQuote(q)
      }
    })
    return () => {
      canceled = true
    }
  }, [quoteId])

  if (!quote) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  return (
    <QuoteQuickDrawerBody
      quote={quote}
      exchangeMode={exchangeMode}
      currentUserId={currentUserId}
      currentUserRole={currentUserRole}
      onDeleted={onDeleted}
      {...(tabParam ? { tabParam } : {})}
      {...(historyParam ? { historyParam } : {})}
    />
  )
}
