'use client'

import { useState } from 'react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import { OfficeQuickDrawerBody } from './office-quick-drawer-body'

/** Drawer lateral con el detalle de un vehículo en oficina: Resumen · Fotos. */
export function OfficeQuickDrawer({
  vehicle,
  onClose,
  tabParam,
  quoteReady,
  canManage,
  onSaved,
}: {
  vehicle: OfficeVehicleCard | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onSaved?: (() => void) | undefined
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
        title={vehicle?.title ?? 'Vehículo'}
        headerExtra={<OriginTag source="office" />}
        side="right"
        size="lg"
        footer={
          vehicle && (
            <QuoteButton
              href={officeQuoteHref(vehicle, returnTo)}
              ready={quoteReady ?? false}
            />
          )
        }
      >
        {vehicle && (
          <OfficeQuickDrawerBody
            vehicle={vehicle}
            {...(tabParam ? { tabParam } : {})}
            canManage={canManage}
            onDirtyChange={setDirty}
            onSaved={onSaved}
          />
        )}
      </Drawer>
      {dialog}
    </>
  )
}
