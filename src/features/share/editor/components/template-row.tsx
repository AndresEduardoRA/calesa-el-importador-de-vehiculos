'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { ImageIcon, MoreVertical, Pencil, Trash2 } from 'lucide-react'
import { useClickOutside } from '@/hooks/use-click-outside'
import { registerOpenModal, unregisterOpenModal } from '@/components/ui/modal'
import { relativeTime } from '@/lib/dates'
import { formatByKey } from '../lib/doc'
import type { ShareTemplate } from '../types'
import type { TemplateActionResult } from '../actions/template-actions'

const KEBAB_BUTTON_CLASS =
  "relative size-7 shrink-0 rounded-lg text-(--color-ink-faint) hover:bg-(--color-surface-2) hover:text-(--color-ink) after:absolute after:-inset-1 after:content-['']"

const MENU_ITEM_CLASS =
  'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-(--color-surface-2)'

const MENU_ITEM_DESTRUCTIVE_CLASS =
  'text-(--color-rust-ink) hover:bg-(--color-rust-soft)'

/**
 * Una fila de "Mis plantillas": miniatura + nombre + meta, más el menú "⋮"
 * (solo si `isOwner` — no se renderiza el trigger para una plantilla ajena,
 * más honesto que mostrarlo deshabilitado y dejar que RLS lo rechace).
 */
export function TemplateRow({
  template,
  isOwner,
  onApply,
  onRename,
  onDelete,
}: {
  template: ShareTemplate
  isOwner: boolean
  onApply: () => void
  onRename: (name: string) => Promise<TemplateActionResult>
  onDelete: () => Promise<TemplateActionResult>
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [renameError, setRenameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  useClickOutside(menuRef, () => setMenuOpen(false), {
    enabled: menuOpen,
    escape: true,
  })

  // El menú vive fuera de un `Drawer`, pero se registra igual: mismo
  // criterio que `event-actions-row.tsx` para que el Escape del modal de
  // confirmar (al eliminar) no le pise el suyo al menú si quedara abierto.
  useEffect(() => {
    if (!menuOpen) {
      return
    }
    registerOpenModal(menuId)
    return () => unregisterOpenModal(menuId)
  }, [menuOpen, menuId])

  function closeMenu() {
    setMenuOpen(false)
  }

  function startRename() {
    closeMenu()
    setRenameError(null)
    setRenaming(true)
  }

  async function submitRename(value: string) {
    const trimmed = value.trim()
    if (trimmed === template.name) {
      setRenaming(false)
      return
    }
    setSaving(true)
    const result = await onRename(trimmed)
    setSaving(false)
    if (result.error) {
      setRenameError(result.error)
      return
    }
    setRenaming(false)
  }

  const format = formatByKey(template.doc.format)
  const meta = `${format.label} · ${relativeTime(template.updatedAt)}`

  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-(--color-line) bg-(--color-surface) p-2">
      <button
        type="button"
        onClick={onApply}
        title={`Usar «${template.name}»`}
        className="h-15 w-8.5 shrink-0 overflow-hidden rounded-md border border-(--color-line) bg-(--color-surface-2)"
      >
        {template.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={template.thumbnail}
            alt=""
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-(--color-ink-faint)">
            <ImageIcon size={14} />
          </span>
        )}
      </button>

      <div className="min-w-0 flex-1">
        {renaming ? (
          <div>
            <input
              type="text"
              autoFocus
              disabled={saving}
              defaultValue={template.name}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  submitRename(e.currentTarget.value)
                } else if (e.key === 'Escape') {
                  setRenaming(false)
                }
              }}
              onBlur={(e) => submitRename(e.currentTarget.value)}
              className="w-full rounded-md border border-(--color-copper) bg-(--color-paper) px-2 py-1 text-sm outline-none"
            />
            {renameError && (
              <p className="mt-1 text-xs text-(--color-rust)">{renameError}</p>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onApply}
            className="block min-w-0 text-left"
          >
            <p className="truncate text-sm font-medium text-(--color-ink)">
              {template.name}
            </p>
            <p className="mt-0.5 text-xs text-(--color-ink-faint)">{meta}</p>
            {!isOwner && (
              <span className="badge mt-1 inline-block">del equipo</span>
            )}
          </button>
        )}
      </div>

      {isOwner && !renaming && (
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="Opciones de la plantilla"
            className={KEBAB_BUTTON_CLASS}
          >
            <MoreVertical size={14} className="mx-auto" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute top-full right-0 z-50 mt-1 w-40 rounded-lg border border-(--color-line-strong) bg-(--color-surface) p-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                onClick={startRename}
                className={MENU_ITEM_CLASS}
              >
                <Pencil size={14} /> Renombrar
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeMenu()
                  onDelete()
                }}
                className={`${MENU_ITEM_CLASS} ${MENU_ITEM_DESTRUCTIVE_CLASS}`}
              >
                <Trash2 size={14} /> Eliminar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
