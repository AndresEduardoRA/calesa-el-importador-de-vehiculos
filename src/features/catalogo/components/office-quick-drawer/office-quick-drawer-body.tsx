'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Globe, Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import {
  PublishToWebPanel,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { updateOfficeVehiclePrice } from '@/features/catalogo/actions/office-actions'
import { setOfficeVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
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
 *
 * Vitrina es un tab propio por el mismo motivo que en China: publicar es una
 * decisión aparte de editar la ficha, y así los controles no quedan pegados al
 * precio (que en Oficina, encima, **sí** es el que ve el visitante — de ahí
 * que este origen no tenga override).
 */
export function OfficeQuickDrawerBody({
  vehicle,
  tabParam,
  canManage,
  canPublish,
  onDirtyChange,
  onSaved,
  onEdit,
  onDelete,
  deleteDisabled,
  deleteDisabledReason,
  busy,
  extraTabs,
  webVisibility,
}: {
  vehicle: OfficeVehicleCard
  /** Param de la URL donde guardar el tab activo; sin él, estado local. */
  tabParam?: string | undefined
  canManage?: boolean | undefined
  /**
   * Permiso `vehicles.showcase.write`, aparte de `canManage`: publicar no
   * habilita editar la compra, el FOB ni la ficha técnica, y editar no
   * habilita publicar. Sin él —o sin `webVisibility`— el tab Vitrina no se
   * monta. Quien llama lo resuelve en el servidor con la perspectiva ya
   * aplicada; los contextos que no lo pasan (el cotizador) no muestran la tab.
   */
  canPublish?: boolean | undefined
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
  /**
   * Estado de vitrina ya resuelto por `officeWebVisibility()`. Sin él —o sin
   * `canPublish`— el tab Vitrina no se monta.
   */
  webVisibility?: WebVisibility | undefined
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
    ...(canPublish && webVisibility
      ? [
          {
            key: 'vitrina',
            label: 'Vitrina',
            showLabel: false,
            icon: <Globe size={14} />,
            content: (
              <PublishToWebPanel
                visibility={webVisibility}
                defaultsPublic
                canManage
                highlight={vehicle.public_highlight}
                priceSource="Sale del «Precio» en USD de la ficha — el mismo que edita el editor de precio del tab Resumen. Oficina no tiene un precio público aparte: lo que se cobra es lo que se publica."
                internalNote="El piso de negociación no sale al sitio ni se lee desde esta pantalla: la ficha del catálogo ni siquiera lo trae."
                onChange={(patch) =>
                  setOfficeVehiclePublishing(vehicle.id, patch)
                }
                onSaved={onSaved}
              />
            ),
          },
        ]
      : []),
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
