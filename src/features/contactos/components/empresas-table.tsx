'use client'

import { ChevronRight, Users } from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/table'
import { TagPill } from '@/components/ui/tag-pill'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import { RELATION_OPTIONS } from '@/features/contactos/types'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'

function NombreCell({ empresa }: { empresa: EmpresaWithCategories }) {
  const relationLabel = RELATION_OPTIONS.find(
    (o) => o.value === empresa.relation,
  )?.label
  return (
    <div className="min-w-0">
      <p className="truncate font-medium">{empresa.name}</p>
      {relationLabel && (
        <p className="mt-0.5">
          <span className="badge badge-copper">{relationLabel}</span>
        </p>
      )}
    </div>
  )
}

function CategoriasCell({
  empresa,
  categorias,
}: {
  empresa: EmpresaWithCategories
  categorias: ContactCategory[]
}) {
  const names = empresa.categoryIds
    .map((id) => categorias.find((c) => c.id === id))
    .filter((c): c is ContactCategory => c != null)
  return (
    <div className="flex flex-wrap items-center gap-1">
      {names.map((c) => (
        <TagPill
          key={c.id}
          tag={{ name: c.name, color: categoryColor(c.name) }}
          className="px-2 py-0.5"
        />
      ))}
    </div>
  )
}

function VisibilidadCell({ empresa }: { empresa: EmpresaWithCategories }) {
  return empresa.visibility === 'shared' ? (
    <span className="badge badge-pine">Compartido</span>
  ) : (
    <span className="badge">Privado</span>
  )
}

export function EmpresasTable({
  rows,
  categorias,
  onRowClick,
}: {
  rows: EmpresaWithCategories[]
  categorias: ContactCategory[]
  onRowClick: (id: string) => void
}) {
  const columns: Column<EmpresaWithCategories>[] = [
    {
      key: 'empresa',
      header: 'Empresa',
      cell: (e) => <NombreCell empresa={e} />,
    },
    {
      key: 'categorias',
      header: 'Categorías',
      cell: (e) => <CategoriasCell empresa={e} categorias={categorias} />,
    },
    {
      key: 'ubicacion',
      header: 'Ubicación',
      cell: (e) => (
        <span className="text-[13px] text-(--color-ink-soft)">
          {[e.city, e.country].filter(Boolean).join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'telefono',
      header: 'Teléfono',
      variant: 'mono',
      cell: (e) => e.phone ?? '—',
    },
    {
      key: 'personas',
      header: 'Personas',
      cell: (e) => (
        <span className="flex items-center gap-1 text-[13px] text-(--color-ink-soft)">
          <Users size={12} className="text-(--color-ink-faint)" />
          {e.personCount}
        </span>
      ),
    },
    {
      key: 'visibilidad',
      header: 'Visibilidad',
      cell: (e) => <VisibilidadCell empresa={e} />,
    },
    {
      key: 'chevron',
      header: <span className="sr-only">Abrir</span>,
      className: 'w-8 text-right',
      cell: () => (
        <ChevronRight size={16} className="text-(--color-ink-faint)" />
      ),
    },
  ]

  return (
    <div className="overflow-hidden rounded-2xl border border-(--color-line)">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(e) => e.id}
        onRowClick={(e) => onRowClick(e.id)}
      />
    </div>
  )
}
