'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import {
  Check,
  Copy,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react'
import { useClickOutside } from '@/hooks/use-click-outside'
import { registerOpenModal, unregisterOpenModal } from '@/components/ui/modal'
import { cn } from '@/lib/utils'
import { resolveStatusActions } from '@/features/agenda/lib/event-permissions'
import type { ActionResult } from '@/features/agenda/types'
import type { FollowUpStatus } from '@/types/database'

const STATUS_ICON: Record<FollowUpStatus, typeof Check> = {
  completed: Check,
  cancelled: X,
  pending: RotateCcw,
}

const KEBAB_BUTTON_CLASS =
  "relative size-8 rounded-lg border border-(--color-line) after:absolute after:-inset-1.5 after:content-['']"

const MENU_ITEM_CLASS =
  'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-(--color-surface-2)'

const MENU_ITEM_DESTRUCTIVE_CLASS =
  'text-(--color-rust-ink) hover:bg-(--color-rust-soft)'

/**
 * Reemplaza a `EventActions`: además de completar/cancelar/reabrir, agrega
 * Editar/Eliminar y el gate de permisos visible. Un solo `busy`/`error`
 * compartido para todos los controles — mismo contrato que `EventActions`
 * ya tenía (el error no se autodescarta, queda hasta el próximo intento).
 *
 * Layout: una acción primaria a ancho completo (`resolveStatusActions`),
 * "Editar" opcional al lado, y un kebab con "Cancelar evento" (solo si
 * `resolveStatusActions` lo ofrece), "Duplicar" (si se ofrece `onDuplicate`)
 * y "Eliminar evento" (destructiva, opcional). El kebab solo se renderiza
 * si tiene al menos un ítem usable — en el mount de solo lectura de
 * `advisor-reminders.tsx` (sin onEdit/onDelete/onDuplicate) desaparece por
 * completo para un evento completado/cancelado, en vez de mostrar un menú
 * con un único ítem deshabilitado.
 */
export function EventActionsRow({
  id,
  status,
  onStatus,
  onEdit,
  onDelete,
  onDuplicate,
  canManage = true,
  disabledReason,
}: {
  id: string
  status: FollowUpStatus
  onStatus: (id: string, status: FollowUpStatus) => Promise<ActionResult>
  /** undefined ⇒ no se ofrece editar (p. ej. drawer de solo estado en /dashboard). */
  onEdit?: () => void
  /** Ya viene envuelto con confirmación + cierre del drawer por quien la pasa. */
  onDelete?: () => Promise<ActionResult>
  /** undefined ⇒ no se puede duplicar (p. ej. sin alta disponible en este mount). */
  onDuplicate?: () => void
  canManage?: boolean
  disabledReason?: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useClickOutside(menuRef, () => setMenuOpen(false), {
    enabled: menuOpen,
    escape: true,
  })

  // El menú vive en un `Drawer`, que también escucha Escape sobre `document`
  // (ver `hasOpenModal()` en `modal.tsx`). Sin este registro, el mismo
  // Escape cerraba el menú Y el drawer entero de un golpe — mismo problema
  // (y misma solución) que `PhotoSwipeViewer`.
  useEffect(() => {
    if (!menuOpen) {
      return
    }
    registerOpenModal(menuId)
    return () => unregisterOpenModal(menuId)
  }, [menuOpen, menuId])

  async function run(fn: () => Promise<ActionResult>) {
    setBusy(true)
    setError(null)
    const res = await fn()
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  /** Cierra el menú al toque, antes de que `run()` resuelva — no importa si
   * la acción termina en éxito o error (el error igual queda en el `<p>`
   * compartido de abajo). */
  function runFromMenu(fn: () => Promise<ActionResult>) {
    setMenuOpen(false)
    run(fn)
  }

  const disabled = busy || !canManage
  const title = !canManage ? disabledReason : undefined

  const { primary, menu } = resolveStatusActions(status)
  const PrimaryIcon = STATUS_ICON[primary.target]
  const canCancel = menu.some((action) => action.target === 'cancelled')
  const hasMenuItems = canCancel || !!onDuplicate || !!onDelete

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => run(() => onStatus(id, primary.target))}
          disabled={disabled}
          title={title}
          className={cn(
            'btn flex-1',
            primary.target === 'completed' ? 'btn-copper' : 'btn-secondary',
          )}
        >
          <PrimaryIcon size={14} /> {primary.label}
        </button>

        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            disabled={disabled}
            title={title}
            className="btn btn-secondary"
          >
            <Pencil size={14} /> Editar
          </button>
        )}

        {hasMenuItems && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              disabled={disabled}
              title={title}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Más acciones"
              className={KEBAB_BUTTON_CLASS}
            >
              <MoreHorizontal size={14} className="mx-auto" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 bottom-full z-50 mb-1 w-52 rounded-lg border border-(--color-line-strong) bg-(--color-surface) p-1 shadow-lg"
              >
                {canCancel && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => runFromMenu(() => onStatus(id, 'cancelled'))}
                    className={MENU_ITEM_CLASS}
                  >
                    <X size={14} /> Cancelar evento
                  </button>
                )}

                {onDuplicate && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      onDuplicate()
                    }}
                    className={MENU_ITEM_CLASS}
                  >
                    <Copy size={14} /> Duplicar
                  </button>
                )}

                {onDelete && (
                  <>
                    <div className="my-1 border-t border-(--color-line)" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runFromMenu(onDelete)}
                      className={`${MENU_ITEM_CLASS} ${MENU_ITEM_DESTRUCTIVE_CLASS}`}
                    >
                      <Trash2 size={14} /> Eliminar evento
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!canManage && disabledReason && (
        <p className="text-sm text-(--color-ink-faint)">{disabledReason}</p>
      )}
      {error && <p className="text-sm text-(--color-rust)">{error}</p>}
    </div>
  )
}
