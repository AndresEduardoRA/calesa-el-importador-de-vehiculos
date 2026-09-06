'use client'

import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { QuoteQuickDrawer } from '@/features/cotizaciones/components/quote-quick-drawer'
import { fetchQuoteDetailById } from '@/features/cotizaciones/queries/quote-detail.client'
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
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let canceled = false
    fetchQuoteDetailById(quoteId).then((q) => {
      if (!canceled) {
        setQuote(q)
        setLoaded(true)
      }
    })
    return () => {
      canceled = true
    }
  }, [quoteId])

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
    />
  )
}
