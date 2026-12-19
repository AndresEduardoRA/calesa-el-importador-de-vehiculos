'use client'

import { useRef, useState } from 'react'
import { MoreHorizontal, Pencil } from 'lucide-react'
import { useClickOutside } from '@/hooks/use-click-outside'
import { TagPill } from '@/components/ui/tag-pill'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

/**
 * "Privada" es la excepción que se marca con color (ámbar); "Compartida"
 * queda neutra — es el estado por defecto del schema y, por la regla de
 * badges del proyecto, si todo tuviera color el color no diría nada.
 *
 * No hay `--color-amber-soft` ni variante `.badge-*` para ámbar (a propósito,
 * ver `globals.css`): el fondo sale de la escala de Tailwind que el proyecto
 * ya usa para esto mismo (`.input-yellow`, `bg-amber-50`/`dark:bg-amber-900`)
 * y el texto de `--color-amber-ink`, el único tono ámbar que sí mide 4.5:1+
 * sobre superficie clara (`docs/DECISIONES.md, 2026-09-08`) y que ya es el
 * texto "ámbar" del resto de la app (`kpi-tile-button.tsx`, `finanzas/lib/tone.ts`).
 */
function VisibilidadChip({
  visibility,
}: {
  visibility: EmpresaWithCategories['visibility']
}) {
  if (visibility === 'private') {
    return (
      <span className="inline-flex items-center rounded-full border border-(--color-amber-ink)/40 bg-amber-50 px-2.5 py-0.5 text-[11.5px] font-medium text-(--color-amber-ink) dark:bg-amber-500/15">
        Privada
      </span>
    )
  }
  return <span className="badge">Compartida</span>
}

export function FichaHeader({
  empresa,
  categorias,
  onEdit,
  onToggleVisibility,
  onDelete,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
  onEdit: () => void
  onToggleVisibility: () => void
  onDelete: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  useClickOutside(menuRef, () => setMenuOpen(false), {
    enabled: menuOpen,
    escape: true,
  })

  const categoriasEmpresa = empresa.categoryIds
    .map((id) => categorias.find((c) => c.id === id))
    .filter((c): c is ContactCategory => c != null)
  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === empresa.relation,
  )?.label
  const place = [empresa.city, empresa.country].filter(Boolean).join(', ')

  return (
    <div className="flex flex-wrap items-start justify-between gap-3.5 border-b border-(--color-line) p-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold tracking-tight">
            {empresa.name}
          </h2>
          {categoriasEmpresa.map((cat) => (
            <TagPill
              key={cat.id}
              tag={{ name: cat.name, color: categoryColor(cat.name) }}
              className="px-2.5 py-0.5"
            />
          ))}
          {relationLabel && <span className="badge">{relationLabel}</span>}
          <VisibilidadChip visibility={empresa.visibility} />
        </div>
        <p className="mt-2 text-[13.5px] text-(--color-ink-soft)">
          {[empresa.address, place].filter(Boolean).join(' · ') ||
            'Sin dirección cargada'}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" onClick={onEdit} className="btn btn-ghost h-11">
          <Pencil size={13} /> Editar
        </button>
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Más acciones"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-(--color-line) text-(--color-ink-soft) hover:bg-(--color-surface-2)"
          >
            <MoreHorizontal size={14} />
          </button>
          {menuOpen && (
            <div className="absolute top-full right-0 z-10 mt-1 w-56 rounded-lg border border-(--color-line) bg-(--color-card-bg) p-1 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onToggleVisibility()
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-(--color-surface-2)"
              >
                {empresa.visibility === 'private'
                  ? 'Compartir con el equipo'
                  : 'Pasar a privada'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onDelete()
                }}
                className="flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-(--color-rust) hover:bg-(--color-rust-soft)"
              >
                Eliminar empresa
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
