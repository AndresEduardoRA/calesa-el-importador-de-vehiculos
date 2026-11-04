'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { QuoteQuickDrawer } from '@/features/cotizaciones/components/quote-quick-drawer'
import {
  fetchQuoteDetailById,
  fetchQuotePairSibling,
} from '@/features/cotizaciones/queries/quote-detail.client'
import type { QuoteDetail } from '@/features/cotizaciones/types'
import type { UserRole } from '@/types/database'

/**
 * Una cotización referenciada en el chat — de cualquier origen (USA/China/
 * Oficina): `QuoteQuickDrawer` no bifurca por `import_source`, así que no
 * hay nada especial que hacer acá por eso (mismo razonamiento que
 * `LogisticsQuoteView`). El botón "Ver ficha completa" del footer ya cubre
 * el pedido de ir a la página completa (`quote-quick-drawer-footer.tsx`).
 */
export function ChatQuoteView({
  quoteId,
  currentUserId,
  currentUserRole,
  onClose,
}: {
  quoteId: string
  currentUserId: string
  currentUserRole: UserRole
  onClose: () => void
}) {
  const [quote, setQuote] = useState<QuoteDetail | null>(null)
  // La otra versión de una pareja dealer 20/40, para pasar de una a otra sin salir del chat.
  const [sibling, setSibling] = useState<QuoteDetail | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let canceled = false
    fetchQuoteDetailById(quoteId).then(async (q) => {
      const other = q?.dealer_pair_id
        ? await fetchQuotePairSibling(q.dealer_pair_id, q.id)
        : null
      if (!canceled) {
        setQuote(q)
        setSibling(other)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [quoteId])

  /** Alterna entre las dos: la abierta pasa a ser la hermana y viceversa. */
  function selectPair(id: string) {
    if (sibling && sibling.id === id) {
      setQuote(sibling)
      setSibling(quote)
    }
  }

  if (!loaded) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 size={18} className="animate-spin text-(--color-ink-faint)" />
      </div>
    )
  }

  return (
    <QuoteQuickDrawer
      quote={quote}
      onClose={onClose}
      currentUserId={currentUserId}
      currentUserRole={currentUserRole}
      pairSibling={sibling}
      onSelectPair={selectPair}
    />
  )
}
