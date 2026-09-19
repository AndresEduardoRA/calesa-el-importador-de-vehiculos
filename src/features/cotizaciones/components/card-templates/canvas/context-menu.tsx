'use client'

import { useEffect, useRef } from 'react'
import { useClickOutside } from '@/hooks/use-click-outside'
import { cn } from '@/lib/utils'
import type {
  ContextMenuActionId,
  ContextMenuEntry,
} from '@/features/cotizaciones/lib/card-templates/context-menu'
import type { NodeAddress } from '@/features/cotizaciones/lib/card-templates/address'

/**
 * El menú contextual (docs/rediseno/plantillas-tarjeta-plan.md §4.d, commit
 * 8 de §14): clic derecho sobre la capa o `Shift+F10`/tecla Menú con el
 * lienzo enfocado. `role="menu"` posicionado junto al punto que lo abrió;
 * flechas recorren, `Enter` ejecuta, `Escape` cierra y devuelve el foco al
 * lienzo (lo hace quien lo monta, vía `onClose`).
 */
export function ContextMenu({
  x,
  y,
  entries,
  onAction,
  onClose,
}: {
  x: number
  y: number
  entries: ContextMenuEntry[]
  onAction: (id: ContextMenuActionId, address: NodeAddress) => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, onClose, { escape: true })

  const actionIndexes = entries
    .map((e, i) => (e.kind === 'action' && !e.disabled ? i : -1))
    .filter((i) => i !== -1)

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    )
    first?.focus()
  }, [])

  function moveFocus(fromIndex: number, direction: 1 | -1) {
    const pos = actionIndexes.indexOf(fromIndex)
    if (pos === -1) {
      return
    }
    const next =
      actionIndexes[
        (pos + direction + actionIndexes.length) % actionIndexes.length
      ]
    const el = ref.current?.querySelectorAll('[role="menuitem"]')[next!] as
      HTMLElement | undefined
    el?.focus()
  }

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="Acciones"
      className="fixed z-50 min-w-44 rounded-lg border border-(--color-line) bg-(--color-surface) p-1 shadow-lg"
      style={{ left: x, top: y }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const current = Number((e.target as HTMLElement).dataset.idx)
          moveFocus(current, e.key === 'ArrowDown' ? 1 : -1)
        }
      }}
    >
      {entries.map((entry, i) => {
        if (entry.kind === 'separator') {
          return (
            <div
              key={i}
              role="separator"
              className="my-1 h-px bg-(--color-line)"
            />
          )
        }
        if (entry.kind === 'heading') {
          return (
            <p
              key={i}
              className="px-2.5 py-1 text-[10px] font-semibold tracking-wide text-(--color-ink-faint) uppercase"
            >
              {entry.label}
            </p>
          )
        }
        return (
          <button
            key={i}
            type="button"
            role="menuitem"
            data-idx={i}
            disabled={entry.disabled}
            aria-disabled={entry.disabled}
            onClick={() => {
              onAction(entry.id, entry.address)
              onClose()
            }}
            className={cn(
              'block w-full rounded-md px-2.5 py-1.5 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40',
              entry.danger
                ? 'text-(--color-rust-ink) hover:bg-(--color-rust-soft)'
                : 'text-(--color-ink) hover:bg-(--color-surface-2)',
            )}
          >
            {entry.label}
          </button>
        )
      })}
    </div>
  )
}
