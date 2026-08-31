'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import { updateOfficeVehiclePrice } from '@/features/catalogo/actions/office-actions'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import { ResumenTab, type OfficePriceDraft } from './resumen-tab'
import { FotosTab } from './fotos-tab'

/**
 * Cuerpo del detalle de un vehículo de oficina. Solo recibe `OfficeVehicleCard`
 * (nunca `OfficeVehicle`): `note`/`min_price_usd` no pueden filtrarse acá ni
 * por descuido, porque no compilarían. Sin subasta ni lote (no existen en este
 * origen), así que solo hay Resumen y Fotos.
 *
 * Dueño del estado de edición de precio (no `ResumenTab`) por la misma razón
 * que en `ChinaQuickDrawerBody`: `DetailTabs` no monta las tabs inactivas.
 */
export function OfficeQuickDrawerBody({
  vehicle,
  tabParam,
  canManage,
  onDirtyChange,
  onSaved,
  onEdit,
  onDelete,
  deleteDisabled,
  deleteDisabledReason,
  busy,
  extraTabs,
}: {
  vehicle: OfficeVehicleCard
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
  canManage?: boolean | undefined
  onDirtyChange?: ((dirty: boolean) => void) | undefined
  onSaved?: (() => void) | undefined
  onEdit?: (() => void) | undefined
  onDelete?: (() => void) | undefined
  deleteDisabled?: boolean | undefined
  deleteDisabledReason?: string | null | undefined
  busy?: boolean | undefined
  /** Tabs adicionales, agregadas después de Fotos. Las usa la ficha completa
   *  (`/vehiculos/oficina/[id]`) para «Cotizaciones»; el drawer no pasa nada. */
  extraTabs?: DetailTabItem[] | undefined
}) {
  const [draft, setDraft] = useState<OfficePriceDraft>({
    price_usd: vehicle.price_usd,
    price_bob: vehicle.price_bob,
  })
  const [editing, setEditing] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Ajuste en render (no en un efecto) para no disparar un render en
  // cascada: ver el comentario equivalente en `ChinaQuickDrawerBody`.
  if (
    !dirty &&
    (draft.price_usd !== vehicle.price_usd ||
      draft.price_bob !== vehicle.price_bob)
  ) {
    setDraft({ price_usd: vehicle.price_usd, price_bob: vehicle.price_bob })
  }

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  function handleFieldChange(name: string, value: number | null) {
    setDraft((d) => ({ ...d, [name]: value }))
    setDirty(true)
    setError(null)
  }

  function handleCancelEdit() {
    setDraft({ price_usd: vehicle.price_usd, price_bob: vehicle.price_bob })
    setEditing(false)
    setDirty(false)
    setError(null)
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const res = await updateOfficeVehiclePrice(vehicle.id, {
        price_usd: draft.price_usd,
        price_bob: draft.price_bob,
      })
      if (res.error) {
        setError(res.error)
        return
      }
      setEditing(false)
      setDirty(false)
      toast.success('Precio actualizado')
      onSaved?.()
    } catch {
      setError('No se pudo guardar. Revisá tu conexión e intentá de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  const tabs: DetailTabItem[] = [
    {
      key: 'resumen',
      label: 'Resumen',
      showLabel: false,
      icon: <Info size={14} />,
      content: (
        <ResumenTab
          vehicle={vehicle}
          canManage={canManage}
          draft={draft}
          editing={editing}
          saving={saving}
          error={error}
          onStartEdit={() => setEditing(true)}
          onCancelEdit={handleCancelEdit}
          onFieldChange={handleFieldChange}
          onSave={() => void handleSave()}
          onEdit={onEdit}
          onDelete={onDelete}
          deleteDisabled={deleteDisabled}
          deleteDisabledReason={deleteDisabledReason}
          busy={busy}
        />
      ),
    },
    {
      key: 'fotos',
      label: 'Fotos',
      showLabel: false,
      icon: <Images size={14} />,
      content: <FotosTab vehicle={vehicle} />,
    },
    ...(extraTabs ?? []),
  ]

  return (
    <DetailTabs
      key={vehicle.id}
      tabs={tabs}
      ariaLabel="Detalle del vehículo"
      defaultKey="resumen"
      {...(tabParam ? { urlParam: tabParam } : {})}
    />
  )
}
