'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { toastError } from '@/lib/toast-error'
import { Archive, ArchiveRestore, Loader2, Pencil, Trash2 } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useConfirm } from '@/components/ui/use-confirm'
import { OriginTag } from '@/components/ui/origin-tag'
import { QuoteButton } from '@/components/ui/quote-button'
import { useCurrentReturnTo } from '@/hooks/use-return-to'
import {
  deleteDealerVehicle,
  setDealerVehicleActive,
} from '@/features/catalogo/actions/dealer-vehicles'
import { dealerQuoteHref } from '@/features/catalogo/lib/quote-links'
import {
  DEALER_PRICE_CONDITIONS,
  dealerHasBothPrices,
} from '@/features/catalogo/lib/dealer-prices'
import type { DealerVehicleDetail } from '@/features/catalogo/types'
import {
  DealerQuickDrawerBody,
  type DealerQuotesContext,
} from './dealer-quick-drawer-body'

/**
 * Drawer lateral con el detalle de una ficha dealer. `detail` llega del servidor
 * (la página la lee por id); mientras llega —`open` sin `detail`— se muestra
 * cargando, para que el clic en una tarjeta responda al instante.
 *
 * Dueño y admin (`canManage`, de la perspectiva) ven Editar, Archivar y Borrar;
 * el asesor ve la ficha y «Cotizar», nada más. La RLS es la que manda: esto es UX.
 */
export function DealerQuickDrawer({
  open,
  detail,
  onClose,
  tabParam,
  quoteReady,
  canManage,
  onEdit,
  onChanged,
  onDeleted,
  quotes,
}: {
  open: boolean
  detail: DealerVehicleDetail | null
  onClose: () => void
  /** Param de la URL donde guardar el tab activo. */
  tabParam?: string | undefined
  quoteReady?: boolean | undefined
  canManage?: boolean | undefined
  onEdit?: (() => void) | undefined
  /** Tras archivar o desarchivar: la lista (que se lee desde el navegador) se vuelve a pedir. */
  onChanged: () => void
  /** Tras borrar: la lista se vuelve a pedir y el id ya no es una ficha «que no existe». */
  onDeleted: (id: string) => void
  /** La pestaña Cotizaciones de la ficha; sin esto no se monta. */
  quotes?: DealerQuotesContext | undefined
}) {
  const returnTo = useCurrentReturnTo()
  const { confirm, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)
  // El mensaje del borrado frenado por una cotización; es de esta ficha.
  const [blocked, setBlocked] = useState<{
    id: string
    message: string
  } | null>(null)

  const v = detail?.vehicle ?? null
  const blockedMessage =
    blocked && blocked.id === v?.id ? blocked.message : null

  async function toggleActive(active: boolean) {
    if (!v) {
      return
    }
    setBusy(true)
    const res = await setDealerVehicleActive(v.id, active)
    setBusy(false)
    if ('error' in res) {
      toastError(res.error)
      return
    }
    setBlocked(null)
    toast.success(active ? 'Ficha desarchivada' : 'Ficha archivada')
    onChanged()
  }

  async function remove() {
    if (!v) {
      return
    }
    const ok = await confirm(
      `Se borra la ficha «${v.title}» con sus fotos. No se puede deshacer.`,
      { title: 'Borrar ficha', confirmLabel: 'Borrar' },
    )
    if (!ok) {
      return
    }
    setBusy(true)
    const res = await deleteDealerVehicle(v.id)
    setBusy(false)
    if ('error' in res) {
      if (res.blocked) {
        setBlocked({ id: v.id, message: res.error })
      } else {
        toastError(res.error)
      }
      return
    }
    toast.success('Ficha borrada')
    onDeleted(v.id)
    onClose()
  }

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        title={v?.title ?? 'Ficha dealer'}
        headerExtra={<OriginTag source="dealer" />}
        side="right"
        size="lg"
        footer={
          v && (
            <div className="space-y-1.5">
              {v.is_active ? (
                // Con los dos precios el asesor elige desde acá cuál entra al cotizador (D5);
                // con uno o ninguno, el «Cotizar» de siempre.
                dealerHasBothPrices(v) ? (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {DEALER_PRICE_CONDITIONS.map((condition) => (
                      <QuoteButton
                        key={condition}
                        href={dealerQuoteHref(v, returnTo, condition)}
                        ready={quoteReady ?? false}
                        label={
                          condition === 'new'
                            ? 'Cotizar a precio nuevo'
                            : 'Cotizar a precio usado'
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <QuoteButton
                    href={dealerQuoteHref(v, returnTo)}
                    ready={quoteReady ?? false}
                  />
                )
              ) : (
                <p className="text-center text-xs text-(--color-ink-faint)">
                  Esta ficha está archivada: no se ofrece para cotizar.
                  {canManage && ' Desarchivala para usarla.'}
                </p>
              )}

              {blockedMessage && (
                <p
                  role="alert"
                  data-testid="dealer-delete-blocked"
                  className="rounded border border-(--color-rust)/40 bg-(--color-rust)/5 px-3 py-2 text-xs text-(--color-rust-ink)"
                >
                  {blockedMessage}
                </p>
              )}

              {canManage && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  {onEdit && (
                    <button
                      type="button"
                      onClick={onEdit}
                      disabled={busy}
                      className="btn btn-secondary btn-sm gap-1"
                    >
                      <Pencil size={13} /> Editar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleActive(!v.is_active)}
                    disabled={busy}
                    className="btn btn-secondary btn-sm gap-1"
                  >
                    {busy ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : v.is_active ? (
                      <Archive size={13} />
                    ) : (
                      <ArchiveRestore size={13} />
                    )}
                    {v.is_active ? 'Archivar' : 'Desarchivar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void remove()}
                    disabled={busy}
                    className="btn btn-ghost btn-sm gap-1 text-(--color-rust-ink)"
                  >
                    <Trash2 size={13} /> Borrar
                  </button>
                </div>
              )}
            </div>
          )
        }
      >
        {detail ? (
          <DealerQuickDrawerBody
            detail={detail}
            {...(tabParam ? { tabParam } : {})}
            canManage={canManage}
            onEdit={onEdit}
            quotes={quotes}
          />
        ) : (
          <p className="py-12 text-center text-sm text-(--color-ink-faint)">
            <Loader2 size={15} className="mr-1 inline animate-spin" />
            Cargando ficha…
          </p>
        )}
      </Drawer>
      {dialog}
    </>
  )
}
