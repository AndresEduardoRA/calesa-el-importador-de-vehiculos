'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil } from 'lucide-react'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { CatalogCategory } from '@/types/database'

/** Editar + Cotizar de la cabecera de la ficha de China. Sin Eliminar: la
 *  action existe pero ninguna superficie de este origen la ofrece hoy. */
export function ChinaVehicleHeaderActions({
  vehicle,
  categories,
  canManage,
  quoteReady,
}: {
  vehicle: CatalogVehicleCard
  categories: CatalogCategory[]
  canManage: boolean
  quoteReady: boolean
}) {
  const router = useRouter()
  const returnTo = useCurrentReturnTo()
  const [editorOpen, setEditorOpen] = useState(false)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="w-44">
        <QuoteButton
          href={chinaQuoteHref(vehicle, returnTo)}
          ready={quoteReady}
        />
      </div>
      {canManage && (
        <button
          type="button"
          onClick={() => setEditorOpen(true)}
          className="btn btn-secondary btn-sm gap-1"
        >
          <Pencil size={13} /> Editar
        </button>
      )}

      {editorOpen && (
        <CatalogVehicleModal
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          categories={categories}
          vehicle={vehicle}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  )
}
