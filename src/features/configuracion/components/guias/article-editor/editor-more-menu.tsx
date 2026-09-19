'use client'

import { useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { useClickOutside } from '@/hooks/use-click-outside'
import { cn } from '@/lib/utils'

export interface EditorMenuItem {
  key: string
  label: string
  icon: React.ReactNode
  /** Pinta el ítem en `--color-rust-ink` (nunca el hue base, `guias-plan.md` §4.b). */
  danger?: boolean
  /** Ítem-enlace (se abre en pestaña nueva); si falta, es `onClick`. */
  href?: string
  onClick?: () => void
}

function itemClassName(danger: boolean | undefined) {
  return cn(
    'flex min-h-11 items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm whitespace-nowrap hover:bg-(--color-surface-2)',
    danger ? 'text-(--color-rust-ink)' : 'text-(--color-ink-soft)',
  )
}

function ItemContent({ item }: { item: EditorMenuItem }) {
  return (
    <>
      {item.icon}
      {item.label}
    </>
  )
}

function MenuItemButton({
  item,
  onSelect,
}: {
  item: EditorMenuItem
  onSelect?: () => void
}) {
  if (item.href) {
    return (
      <a
        href={item.href}
        target="_blank"
        rel="noopener noreferrer"
        className={itemClassName(item.danger)}
        onClick={onSelect}
      >
        <ItemContent item={item} />
      </a>
    )
  }
  return (
    <button
      type="button"
      className={itemClassName(item.danger)}
      onClick={() => {
        onSelect?.()
        item.onClick?.()
      }}
    >
      <ItemContent item={item} />
    </button>
  )
}

/**
 * «⋯» del encabezado del editor. Regla de colapso (`guias-plan.md` §0,
 * decisión 4): con menos de dos acciones disponibles, esconderlas detrás de
 * un botón de uno solo no suma nada — se muestran sueltas; con cero,
 * ni eso.
 */
export function EditorMoreMenu({ items }: { items: EditorMenuItem[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useClickOutside(ref, () => setOpen(false), { enabled: open, escape: true })

  if (items.length === 0) {
    return null
  }

  if (items.length === 1) {
    const [only] = items
    return only ? <MenuItemButton item={only} /> : null
  }

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Más acciones"
        aria-expanded={open}
        className="btn btn-ghost btn-sm size-11 lg:size-8"
      >
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-10 mt-1 min-w-52 rounded-lg border border-(--color-line) bg-(--color-surface) p-1 shadow-lg">
          {items.map((item) => (
            <MenuItemButton
              key={item.key}
              item={item}
              onSelect={() => setOpen(false)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
