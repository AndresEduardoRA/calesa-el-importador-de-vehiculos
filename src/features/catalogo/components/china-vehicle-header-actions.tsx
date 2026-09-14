'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Pencil } from 'lucide-react'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import { CatalogVehicleModal } from '@/features/cotizaciones/china/components/quote/catalog-vehicle-modal'
import { ChinaVehicleDeleteButton } from '@/features/catalogo/components/china-vehicle-delete-button'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import type { CatalogCategory } from '@/types/database'

/** Editar + Eliminar + Cotizar de la cabecera de la ficha de China. */
export function ChinaVehicleHeaderActions({
  vehicle,
  categories,
  canManage,
  quoteReady,
  deleteGate,
}: {
  vehicle: CatalogVehicleCard
  categories: CatalogCategory[]
  canManage: boolean
  quoteReady: boolean
  /** Resuelto en el servidor (page.tsx), como en la ficha de Oficina — solo
   *  tiene sentido cuando `canManage`. */
  deleteGate: { blocked: boolean; reason: string | null; orphanCount: number }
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
      {canManage && (
        <ChinaVehicleDeleteButton
          id={vehicle.id}
          blocked={deleteGate.blocked}
          reason={deleteGate.reason}
          orphanCount={deleteGate.orphanCount}
          onDeleted={() => {
            router.replace('/vehiculos?origen=china')
            router.refresh()
          }}
        />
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
