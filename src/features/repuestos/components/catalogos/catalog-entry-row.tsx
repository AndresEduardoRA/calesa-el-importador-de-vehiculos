'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, RotateCw, Trash2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PartsCatalogEntry } from '../../types'
import { CatalogEntryForm } from './catalog-entry-form'

/**
 * Un valor de catálogo. Sin `canWrite` es solo texto: nombre, descripción y
 * la marca «desactivado». Con él suma subir/bajar (solo entre los activos),
 * editar en línea, desactivar/reactivar y eliminar — este último solo si
 * nada lo referencia (`referenceCount === 0`); si algo sí, en su lugar se lee
 * cuántas filas lo usan, y desactivar sigue disponible.
 */
export function CatalogEntryRow({
  entry,
  canWrite,
  busy,
  referenceCount,
  canMoveUp,
  canMoveDown,
  onUpdate,
  onSetActive,
  onMove,
  onDelete,
}: {
  entry: PartsCatalogEntry
  canWrite: boolean
  busy: boolean
  referenceCount: number
  canMoveUp: boolean
  canMoveDown: boolean
  onUpdate: (name: string, description: string) => Promise<boolean>
  onSetActive: (isActive: boolean) => void
  onMove: (direction: 'up' | 'down') => void
  onDelete: () => void
}) {
  const [editing, setEditing] = useState(false)

  if (editing) {
    return (
      <li className="rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-2.5">
        <CatalogEntryForm
          initialName={entry.name}
          initialDescription={entry.description ?? ''}
          submitLabel="Guardar"
          busy={busy}
          onSubmit={async (name, description) => {
            const ok = await onUpdate(name, description)
            if (ok) {
              setEditing(false)
            }
            return ok
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    )
  }

  return (
    <li
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-(--color-line) px-2.5 py-2',
        entry.isActive ? 'bg-(--color-surface)' : 'bg-(--color-paper-soft)',
      )}
    >
      {canWrite && entry.isActive && (
        <div className="flex flex-none flex-col">
          <button
            type="button"
            disabled={busy || !canMoveUp}
            onClick={() => onMove('up')}
            aria-label={`Subir ${entry.name}`}
            className="text-(--color-ink-faint) enabled:hover:text-(--color-ink) disabled:opacity-30"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={busy || !canMoveDown}
            onClick={() => onMove('down')}
            aria-label={`Bajar ${entry.name}`}
            className="text-(--color-ink-faint) enabled:hover:text-(--color-ink) disabled:opacity-30"
          >
            <ArrowDown size={13} />
          </button>
        </div>
      )}

      <div className="min-w-[8rem] flex-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <span
            className={cn(
              'text-[12.5px] font-medium break-words text-(--color-ink)',
              !entry.isActive && 'opacity-60',
            )}
          >
            {entry.name}
          </span>
          {!entry.isActive && (
            <span className="flex-none rounded-lg bg-(--color-surface-3) px-1.5 py-px text-[9.5px] font-semibold text-(--color-ink-soft)">
              desactivado
            </span>
          )}
        </div>
        {entry.description && (
          <p className="m-0 text-[11px] leading-snug break-words text-(--color-ink-faint)">
            {entry.description}
          </p>
        )}
        {canWrite && referenceCount > 0 && (
          <p className="m-0 text-[11px] leading-snug text-(--color-ink-faint)">
            En uso: {referenceCount} referencia
            {referenceCount === 1 ? '' : 's'}
          </p>
        )}
      </div>

      {canWrite && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => setEditing(true)}
            aria-label={`Editar ${entry.name}`}
            className="btn btn-ghost btn-sm !text-[11.5px]"
          >
            <Pencil size={12} /> Editar
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSetActive(!entry.isActive)}
            aria-label={`${entry.isActive ? 'Desactivar' : 'Reactivar'} ${entry.name}`}
            className="btn btn-ghost btn-sm !text-[11.5px]"
          >
            {entry.isActive ? (
              'Desactivar'
            ) : (
              <>
                <RotateCw size={12} /> Reactivar
              </>
            )}
          </button>
          {referenceCount === 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={onDelete}
              aria-label={`Eliminar ${entry.name}`}
              className="btn btn-ghost btn-sm !text-[11.5px] text-(--color-rust-ink)"
            >
              <Trash2 size={12} /> Eliminar
            </button>
          )}
        </div>
      )}
    </li>
  )
}
