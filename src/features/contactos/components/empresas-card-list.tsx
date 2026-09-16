'use client'

import { Users } from 'lucide-react'
import { TagPill } from '@/components/ui/tag-pill'
import { initials } from '@/lib/utils'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { groupEmpresasByCategoria } from '@/features/contactos/lib/group-empresas'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { GrupoHeader } from './empresas-list/grupo-header'

/**
 * Card táctil (mínimo 44px de alto entre el avatar de 44px y el padding):
 * es la fila de este flujo en teléfono, tocarla lleva a la ficha completa —
 * ya no abre el drawer de consulta.
 */
function EmpresaCard({
  empresa,
  color,
  categorias,
  onClick,
}: {
  empresa: EmpresaWithCategories
  color: string
  categorias: ContactCategory[]
  onClick: () => void
}) {
  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === empresa.relation,
  )?.label
  const names = empresa.categoryIds
    .map((id) => categorias.find((c) => c.id === id))
    .filter((c): c is ContactCategory => c != null)

  return (
    <button
      type="button"
      onClick={onClick}
      className="card flex w-full items-start gap-3 p-3.5 text-left"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold"
        style={{ background: `${color}1f`, color }}
      >
        {initials(empresa.name)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-medium">{empresa.name}</p>
          {empresa.visibility === 'private' ? (
            <span className="inline-flex shrink-0 items-center rounded-full border border-(--color-amber-ink)/40 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-(--color-amber-ink) dark:bg-amber-500/15">
              Privada
            </span>
          ) : (
            <span className="badge shrink-0">Compartida</span>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {names.map((c) => (
            <TagPill
              key={c.id}
              tag={{ name: c.name, color: categoryColor(c.name) }}
              className="px-2 py-0.5"
            />
          ))}
          {relationLabel && <span className="badge">{relationLabel}</span>}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="truncate text-[12.5px] text-(--color-ink-faint)">
            {[empresa.city, empresa.country].filter(Boolean).join(', ') || '—'}
          </p>
          <span className="flex shrink-0 items-center gap-1 text-[12.5px] text-(--color-ink-faint)">
            <Users size={12} /> {empresa.people.length}
          </span>
        </div>
      </div>
    </button>
  )
}

export function EmpresasCardList({
  empresas,
  categorias,
  onRowClick,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  onRowClick: (id: string) => void
}) {
  const groups = groupEmpresasByCategoria(empresas, categorias)

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <div key={group.key} className="space-y-2.5">
          <GrupoHeader
            name={group.name}
            color={group.color}
            count={group.count}
          />
          {group.empresas.map((empresa) => (
            <EmpresaCard
              key={`${group.key}:${empresa.id}`}
              empresa={empresa}
              color={group.color}
              categorias={categorias}
              onClick={() => onRowClick(empresa.id)}
            />
          ))}
        </div>
      ))}
    </div>
  )
}
