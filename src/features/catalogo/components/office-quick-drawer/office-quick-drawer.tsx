'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { officeQuoteHref } from '@/features/catalogo/lib/quote-links'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import type { OfficeVehicleCard } from '@/features/catalogo/types'
import { OfficeQuickDrawerBody } from './office-quick-drawer-body'

/** Drawer lateral con el detalle de un vehículo en oficina: Resumen · Fotos. */
export function OfficeQuickDrawer({
  vehicle,
  onClose,
  tabParam,
  quoteReady,
  canManage,
  canPublish,
  onSaved,
  onEdit,
  onDelete,
  deleteDisabled,
  deleteDisabledReason,
  busy,
  webVisibility,
}: {
  vehicle: OfficeVehicleCard | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  /** `vehicles.showcase.write`: habilita el tab Vitrina (ver el cuerpo). */
  canPublish?: boolean | undefined
  onSaved?: (() => void) | undefined
  onEdit?: (() => void) | undefined
  onDelete?: (() => void) | undefined
  deleteDisabled?: boolean | undefined
  deleteDisabledReason?: string | null | undefined
  busy?: boolean | undefined
  /** Ya resuelto por el listado, que es quien tiene `show_office`. */
  webVisibility?: WebVisibility | undefined
}) {
  const router = useRouter()
  const returnTo = useCurrentReturnTo()
  const [dirty, setDirty] = useState(false)
  const { confirm, dialog } = useConfirm()
  const fullPageHref = vehicle
    ? withReturnTo(`/vehiculos/oficina/${vehicle.id}`, returnTo)
    : ''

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

  async function confirmDiscardIfDirty(): Promise<boolean> {
    if (!dirty) {
      return true
    }
    const ok = await confirm(
      'Tenés cambios sin guardar en el precio. ¿Descartarlos?',
      { title: 'Cambios sin guardar', confirmLabel: 'Descartar' },
    )
    if (ok) {
      setDirty(false)
    }
    return ok
  }

  async function requestClose() {
    if (await confirmDiscardIfDirty()) {
      onClose()
    }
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
            <div className="space-y-1.5">
              <QuoteButton
                href={officeQuoteHref(vehicle, returnTo)}
                ready={quoteReady ?? false}
              />
              <Link
                href={fullPageHref}
                onClick={(e) => {
                  // Click derecho / cmd·ctrl·shift·alt / no-izquierdo: el
                  // navegador abre en pestaña o ventana nueva y ESTA pestaña
                  // nunca navega — no hay nada que descartar, dejar pasar tal
                  // cual (mismo chequeo que ya usa BackLink).
                  if (
                    e.button !== 0 ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.shiftKey ||
                    e.altKey
                  ) {
                    return
                  }
                  if (!dirty) {
                    return
                  }
                  e.preventDefault()
                  void (async () => {
                    const ok = await confirmDiscardIfDirty()
                    // Si cancela: el preventDefault de arriba ya frenó la
                    // navegación, así que no hacer nada alcanza — el drawer
                    // sigue abierto y el draft de precio, intacto. Solo si
                    // confirma se navega de forma programática.
                    if (ok) {
                      router.push(fullPageHref)
                    }
                  })()
                }}
                className="btn btn-secondary w-full justify-center gap-2"
              >
                <ExternalLink size={13} /> Ver página completa
              </Link>
            </div>
          )
        }
      >
        {vehicle && (
          <OfficeQuickDrawerBody
            vehicle={vehicle}
            {...(tabParam ? { tabParam } : {})}
            canManage={canManage}
            canPublish={canPublish}
            onDirtyChange={setDirty}
            onSaved={onSaved}
            onEdit={onEdit}
            onDelete={onDelete}
            deleteDisabled={deleteDisabled}
            deleteDisabledReason={deleteDisabledReason}
            busy={busy}
            {...(webVisibility ? { webVisibility } : {})}
          />
        )}
      </Drawer>
      {dialog}
    </>
  )
}
