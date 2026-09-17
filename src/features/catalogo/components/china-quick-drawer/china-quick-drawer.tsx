'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import { withReturnTo } from '@/lib/return-to'
import { chinaQuoteHref } from '@/features/catalogo/lib/quote-links'
import { chinaCatalogVehicleDeleteGate } from '@/features/cotizaciones/lib/china-catalog-delete-gate'
import { fetchCatalogVehicleQuoteFlags } from '@/features/cotizaciones/china/queries/catalog-vehicle-quote-flags.client'
import type { WebVisibility } from '@/components/ui/publish-to-web'
import type { CatalogVehicleCard } from '@/features/cotizaciones/types'
import { ChinaVehicleDeleteButton } from '@/features/catalogo/components/china-vehicle-delete-button'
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
  webVisibility,
}: {
  vehicle: CatalogVehicleCard | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onSaved?: (() => void) | undefined
  onEdit?: (() => void) | undefined
  /** Ya resuelto por el listado, que es quien tiene las categorías y el
   *  interruptor `show_china`. */
  webVisibility?: WebVisibility | undefined
}) {
  const router = useRouter()
  const returnTo = useCurrentReturnTo()
  const [dirty, setDirty] = useState(false)
  const { confirm, dialog } = useConfirm()
  const fullPageHref = vehicle
    ? withReturnTo(`/vehiculos/china/${vehicle.id}`, returnTo)
    : ''

  // Estado del gate de borrado para el vehículo abierto: se pide recién acá
  // (no precalculado para toda la grilla, no una consulta por card — ver
  // `catalog-vehicle-quote-flags.client.ts`). `null` mientras no hay
  // respuesta todavía: el botón Eliminar no se muestra hasta tenerla, para no
  // mostrar un estado "no bloqueado" que todavía no se verificó.
  const [deleteGate, setDeleteGate] = useState<{
    blocked: boolean
    reason: string | null
    orphanCount: number
  } | null>(null)

  // Cambiar de vehículo siempre pasa por un cierre del drawer (la grilla de
  // atrás queda tapada por el backdrop), pero por las dudas: no arrastrar un
  // dirty (ni un gate de borrado) de la ficha anterior a la nueva. Ajuste en
  // render, no en un efecto (mismo patrón que `prevQ`/`prevCategoryId` en
  // `ChinaCatalogClient`).
  const [prevVehicleId, setPrevVehicleId] = useState(vehicle?.id ?? null)
  if ((vehicle?.id ?? null) !== prevVehicleId) {
    setPrevVehicleId(vehicle?.id ?? null)
    setDirty(false)
    setDeleteGate(null)
  }

  useEffect(() => {
    if (!canManage || !vehicle) {
      return
    }
    let active = true
    fetchCatalogVehicleQuoteFlags(vehicle.id)
      .then((flags) => {
        if (active) {
          setDeleteGate(chinaCatalogVehicleDeleteGate(flags))
        }
      })
      .catch(() => {
        // Sin gate resuelto el botón no se muestra — falla en silencio hacia
        // "no ofrecer Eliminar" en vez de un toast por algo que todavía no se
        // intentó hacer.
      })
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canManage, vehicle?.id])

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
        title={vehicle?.description ?? 'Vehículo'}
        headerExtra={<OriginTag source="china" />}
        side="right"
        size="lg"
        footer={
          vehicle && (
            <div className="space-y-1.5">
              <QuoteButton
                href={chinaQuoteHref(vehicle, returnTo)}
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
              {canManage && deleteGate && (
                <ChinaVehicleDeleteButton
                  id={vehicle.id}
                  blocked={deleteGate.blocked}
                  reason={deleteGate.reason}
                  orphanCount={deleteGate.orphanCount}
                  onDeleted={() => {
                    onClose()
                    onSaved?.()
                  }}
                />
              )}
            </div>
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
            {...(webVisibility ? { webVisibility } : {})}
          />
        )}
      </Drawer>
      {dialog}
    </>
  )
}
