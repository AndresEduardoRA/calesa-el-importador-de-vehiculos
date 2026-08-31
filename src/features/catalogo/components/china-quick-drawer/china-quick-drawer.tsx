'use client'

import { useState } from 'react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { ChinaQuickDrawerBody } from './china-quick-drawer-body'

/** Drawer lateral con el detalle de un vehículo del catálogo China: Resumen · Fotos. */
export function ChinaQuickDrawer({
  vehicle,
  onClose,
  tabParam,
  quoteReady,
  canManage,
  onSaved,
  onEdit,
}: {
  vehicle: CatalogVehicleCard | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onSaved?: (() => void) | undefined
  onEdit?: (() => void) | undefined
}) {
  const returnTo = useCurrentReturnTo()
  const [dirty, setDirty] = useState(false)
  const { confirm, dialog } = useConfirm()

  // Cambiar de vehículo siempre pasa por un cierre del drawer (la grilla de
  // atrás queda tapada por el backdrop), pero por las dudas: no arrastrar un
  // dirty de la ficha anterior a la nueva. Ajuste en render, no en un efecto
  // (mismo patrón que `prevQ`/`prevCategoryId` en `ChinaCatalogClient`).
  const [prevVehicleId, setPrevVehicleId] = useState(vehicle?.id ?? null)
  if ((vehicle?.id ?? null) !== prevVehicleId) {
    setPrevVehicleId(vehicle?.id ?? null)
    setDirty(false)
  }

  // Abrir el editor desde acá NO pasa por `requestClose`: no descarta el
  // draft de precio sin guardar. Se apila igual que ya se apila el propio
  // modal de `useConfirm` (que tampoco toca `dirty` al abrirse encima del
  // drawer). Antes de este cambio esta combinación no existía (el backdrop
  // tapaba el botón Editar de la card); ahora sí. Riesgo aceptado: si se
  // guarda el precio desde el editor completo y después, con un draft viejo,
  // se guarda desde el editor de precio inline de este tab, gana el último
  // guardado. Gatear esto exigiría exponer un reset del draft desde el shell
  // hacia el body — no vale la pena para una colisión que requiere varios
  // pasos deliberados.

  async function requestClose() {
    if (dirty) {
      const ok = await confirm(
        'Tenés cambios sin guardar en el precio. ¿Descartarlos?',
        { title: 'Cambios sin guardar', confirmLabel: 'Descartar' },
      )
      if (!ok) {
        return
      }
    }
    setDirty(false)
    onClose()
  }

  return (
    <>
      <Drawer
        open={vehicle !== null}
        onClose={() => void requestClose()}
        title={vehicle?.description ?? 'Vehículo'}
        headerExtra={<OriginTag source="china" />}
        side="right"
        size="lg"
        footer={
          vehicle && (
            <QuoteButton
              href={chinaQuoteHref(vehicle, returnTo)}
              ready={quoteReady ?? false}
            />
          )
        }
      >
        {vehicle && (
          <ChinaQuickDrawerBody
            vehicle={vehicle}
            {...(tabParam ? { tabParam } : {})}
            canManage={canManage}
            onDirtyChange={setDirty}
            onSaved={onSaved}
            onEdit={onEdit}
          />
        )}
      </Drawer>
      {dialog}
    </>
  )
}
