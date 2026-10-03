'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { FileText, Globe, Images, Info } from 'lucide-react'
import { DetailTabs, type DetailTabItem } from '@/components/ui/detail-tabs'
import {
  PublishToWebPanel,
  type WebVisibility,
} from '@/components/ui/publish-to-web'
import { updateVehicle } from '@/features/cotizaciones/catalog-actions'
import { setCatalogVehiclePublishing } from '@/features/catalogo/actions/publish-actions'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { ResumenTab, type ChinaPriceDraft } from './resumen-tab'
import { FotosTab } from './fotos-tab'
import { FichaTecnicaTab } from './ficha-tecnica-tab'

/**
 * Cuerpo del detalle de un vehículo del catálogo China: sin subasta ni lote
 * (no existen en este origen), así que solo hay Resumen, Fotos y Ficha
 * técnica — no se fuerzan las tabs de USA por simetría.
 *
 * Dueño del estado de edición de precio (no `ResumenTab`): `DetailTabs` solo
 * monta el contenido de la tab activa, así que un `useState` dentro de
 * `ResumenTab` perdería la edición en curso al pasar a la tab Fotos y volver.
 * Este componente sí se desmonta/monta entero en cada apertura del drawer
 * (`{vehicle && <ChinaQuickDrawerBody .../>}` en el shell), así que sembrar
 * el draft desde `vehicle` al montar es correcto sin necesitar un reset aparte.
 *
 * **Vitrina es un tab propio, no una sección del Resumen.** `DetailTabs` monta
 * sólo el tab activo, así que los controles de publicación nunca quedan al
 * lado del precio de compra China ni del FOB — que son costo interno y no
 * salen al sitio por ninguna columna de `web.vehiculos_china`. Separarlos es
 * la forma barata de que no se confundan.
 */
export function ChinaQuickDrawerBody({
  vehicle,
  tabParam,
  canManage,
  canPublish,
  onDirtyChange,
  onSaved,
  onEdit,
  extraTabs,
  webVisibility,
}: {
  vehicle: CatalogVehicleCard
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
  /** Tabs adicionales, agregadas después de Ficha técnica. Las usa la ficha
   *  completa (`/vehiculos/china/[id]`) para «Cotizaciones»; el drawer no
   *  pasa nada. */
  extraTabs?: DetailTabItem[] | undefined
  /**
   * Estado de vitrina ya resuelto por `chinaWebVisibility()`. Sin él —o sin
   * `canPublish`— el tab Vitrina no se monta: quien no puede publicar tampoco
   * necesita el diagnóstico.
   */
  webVisibility?: WebVisibility | undefined
}) {
  const [draft, setDraft] = useState<ChinaPriceDraft>({
    purchase_price_china: vehicle.purchase_price_china,
    fob_usd: vehicle.fob_usd,
  })
  const [editing, setEditing] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Resincroniza desde props frescas (nuestro propio refetch al asentarse, o
  // una edición concurrente de otro admin) mientras no haya una edición en
  // curso sin guardar — nunca pisa un draft dirty. Ajuste en render (no en un
  // efecto) para no disparar un render en cascada.
  if (
    !dirty &&
    (draft.purchase_price_china !== vehicle.purchase_price_china ||
      draft.fob_usd !== vehicle.fob_usd)
  ) {
    setDraft({
      purchase_price_china: vehicle.purchase_price_china,
      fob_usd: vehicle.fob_usd,
    })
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
    setDraft({
      purchase_price_china: vehicle.purchase_price_china,
      fob_usd: vehicle.fob_usd,
    })
    setEditing(false)
    setDirty(false)
    setError(null)
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      const res = await updateVehicle(vehicle.id, {
        purchase_price_china: draft.purchase_price_china,
        fob_usd: draft.fob_usd,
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
    {
      key: 'ficha',
      label: 'Ficha técnica',
      showLabel: false,
      icon: <FileText size={14} />,
      content: <FichaTecnicaTab vehicle={vehicle} canManage={canManage} />,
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
                defaultsPublic={false}
                canManage
                highlight={vehicle.public_highlight}
                priceOverride={{
                  usd: vehicle.public_price_usd,
                  note: vehicle.public_price_note,
                }}
                priceSource="Hoy el sitio publica este número tal cual. Cuando exista el rango automático (docs/precio-publico.md) el precio se va a derivar de la fórmula del cotizador, y este campo pasa a ser el override de la BASE de ese cálculo: si tiene valor, manda y la fórmula no corre para este vehículo. No es un precio paralelo ni convive con el calculado."
                internalNote="La «Compra China» y el FOB del tab Resumen son costo de compra: no salen al sitio por ninguna columna de la vista pública, y este campo no se deriva de ellos."
                onChange={(patch) =>
                  setCatalogVehiclePublishing(vehicle.id, patch)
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
