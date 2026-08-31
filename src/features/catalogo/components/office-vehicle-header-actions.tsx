'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Pencil } from 'lucide-react'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import { fetchOfficeVehicleForEdit } from '@/features/catalogo/queries/office-vehicle-edit.client'
import { OfficeVehicleModal } from '@/features/catalogo/components/office-vehicle-modal'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import type { OfficeVehicle } from '@/types/database'

/**
 * Editar + Cotizar de la cabecera de la ficha de Oficina. Editar resuelve su
 * propio fetch on-click (`fetchOfficeVehicleForEdit`, mismo patrón que
 * `OfficeCatalogClient.openEdit()`) en vez de recibir la ficha completa por
 * props — así el gate de Modo Live del sidebar «Interno» no condiciona poder
 * editar.
 */
export function OfficeVehicleHeaderActions({
  vehicle,
  canManage,
  quoteReady,
}: {
  vehicle: OfficeVehicleCard
  canManage: boolean
  quoteReady: boolean
}) {
  const returnTo = useCurrentReturnTo()
  const [editing, setEditing] = useState<OfficeVehicle | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)
  const [loadingEdit, setLoadingEdit] = useState(false)

  async function openEdit() {
    setLoadingEdit(true)
    try {
      const full = await fetchOfficeVehicleForEdit(vehicle.id)
      if (!full) {
        toast.error('No se encontró el vehículo.')
        return
      }
      setEditing(full)
      setEditorOpen(true)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir el editor')
    } finally {
      setLoadingEdit(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="space-y-1">
        <div className="w-44">
          <QuoteButton
            href={officeQuoteHref(vehicle, returnTo)}
            ready={quoteReady}
          />
        </div>
        {vehicle.status === 'sold' && (
          <p className="text-center text-xs text-(--color-ink-faint)">
            Este vehículo figura vendido en el catálogo.
          </p>
        )}
      </div>
      {canManage && (
        <button
          type="button"
          onClick={() => void openEdit()}
          disabled={loadingEdit}
          className="btn btn-secondary btn-sm gap-1"
        >
          <Pencil size={13} /> Editar
        </button>
      )}

      {editorOpen && (
        <OfficeVehicleModal
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          vehicle={editing}
        />
      )}
    </div>
  )
}
