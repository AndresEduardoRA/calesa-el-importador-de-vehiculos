'use client'

import { Eye, EyeOff, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import type { HelpLink } from '@/types/database'

const headingCls =
  'text-xs font-semibold tracking-wide uppercase text-(--color-ink-soft)'

const iconBtn = 'shrink-0 text-(--color-ink-faint) hover:text-(--color-copper)'

/**
 * Vista de gestión del drawer. Sólo presentación: cada botón delega en el
 * padre, que es dueño del estado y de llamar a las actions. Los globales sólo
 * se ocultan/muestran (no son de este usuario); los personales tienen el CRUD.
 */
export function HelpManageSection({
  globals,
  personal,
  hidden,
  busyId,
  onToggleHidden,
  onAdd,
  onEdit,
  onDelete,
}: {
  globals: HelpLink[]
  personal: HelpLink[]
  /** Ids de globales que este usuario ocultó. */
  hidden: Set<string>
  /** Id de la fila con una mutación en vuelo, o `null`. */
  busyId: string | null
  onToggleHidden: (link: HelpLink, hide: boolean) => void
  onAdd: () => void
  onEdit: (link: HelpLink) => void
  onDelete: (link: HelpLink) => void
}) {
  return (
    <div className="space-y-5">
      {/* Globales: ocultar/mostrar (no desaparecen de esta lista) */}
      <div>
        <p className={`mb-2 ${headingCls}`}>Links globales</p>
        <ul className="space-y-1.5">
          {globals.map((l) => {
            const isHidden = hidden.has(l.id)
            return (
              <li
                key={l.id}
                className={`flex items-center justify-between gap-3 rounded border border-(--color-line) px-3 py-2 text-sm ${
                  isHidden ? 'opacity-40' : ''
                }`}
              >
                <span className="truncate">{l.name}</span>
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => onToggleHidden(l, !isHidden)}
                  aria-label={isHidden ? 'Mostrar link' : 'Ocultar link'}
                  className={iconBtn}
                >
                  {busyId === l.id ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : isHidden ? (
                    <EyeOff size={14} />
                  ) : (
                    <Eye size={14} />
                  )}
                </button>
              </li>
            )
          })}
          {globals.length === 0 && (
            <li className="text-sm text-(--color-ink-faint)">
              Sin links globales.
            </li>
          )}
        </ul>
      </div>

      {/* Personales: crear / editar / borrar */}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className={headingCls}>Mis links</p>
          <button
            type="button"
            onClick={onAdd}
            className="btn btn-ghost btn-sm"
          >
            <Plus size={14} /> Agregar
          </button>
        </div>

        <ul className="space-y-1.5">
          {personal.map((l) => (
            <li
              key={l.id}
              className="flex items-center justify-between gap-3 rounded border border-(--color-line) px-3 py-2 text-sm"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{l.name}</span>
                <span className="block truncate text-xs text-(--color-ink-faint)">
                  {l.url}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEdit(l)}
                  aria-label="Editar link"
                  className={iconBtn}
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => onDelete(l)}
                  aria-label="Eliminar link"
                  className="shrink-0 text-(--color-ink-faint) hover:text-(--color-rust)"
                >
                  {busyId === l.id ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Trash2 size={14} />
                  )}
                </button>
              </span>
            </li>
          ))}
          {personal.length === 0 && (
            <li className="text-sm text-(--color-ink-faint)">
              Sin links propios.
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
