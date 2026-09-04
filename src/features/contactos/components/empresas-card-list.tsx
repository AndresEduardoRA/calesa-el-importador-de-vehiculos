'use client'

import { Users } from 'lucide-react'
import { TagPill } from '@/components/ui/tag-pill'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

export function EmpresasCardList({
  rows,
  categorias,
  onRowClick,
}: {
  rows: EmpresaWithCategories[]
  categorias: ContactCategory[]
  onRowClick: (id: string) => void
}) {
  return (
    <div className="space-y-2.5">
      {rows.map((e) => {
        const relationLabel = RELATION_OPTIONS.find(
          (o) => o.value === e.relation,
        )?.label
        const names = e.categoryIds
          .map((id) => categorias.find((c) => c.id === id))
          .filter((c): c is ContactCategory => c != null)
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => onRowClick(e.id)}
            className="card block w-full p-3.5 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="truncate font-medium">{e.name}</p>
              {e.visibility === 'shared' ? (
                <span className="badge badge-pine shrink-0">Compartido</span>
              ) : (
                <span className="badge shrink-0">Privado</span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {relationLabel && (
                <span className="badge badge-copper">{relationLabel}</span>
              )}
              {names.map((c) => (
                <TagPill
                  key={c.id}
                  tag={{ name: c.name, color: categoryColor(c.name) }}
                  className="px-2 py-0.5"
                />
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="truncate text-[12.5px] text-(--color-ink-faint)">
                {[e.city, e.country].filter(Boolean).join(', ') || '—'}
              </p>
              <span className="flex shrink-0 items-center gap-1 text-[12.5px] text-(--color-ink-faint)">
                <Users size={12} /> {e.personCount}
              </span>
            </div>
          </button>
        )
      })}
    </div>
  )
}
