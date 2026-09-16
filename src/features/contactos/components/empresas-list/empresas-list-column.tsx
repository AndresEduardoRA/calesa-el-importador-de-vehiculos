'use client'

import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { ListSearch } from '@/components/ui/list-search'
import { EmptyState } from '@/components/ui/ui'
import {
  filterEmpresas,
  type VisibilityFilterValue,
} from '@/features/contactos/lib/contactos-filters'
import { groupEmpresasByCategoria } from '@/features/contactos/lib/group-empresas'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { GrupoHeader } from './grupo-header'
import { EmpresaRow } from './empresa-row'

const VISIBILITY_CHIPS: { value: 'shared' | 'private'; label: string }[] = [
  { value: 'shared', label: 'Compartidas' },
  { value: 'private', label: 'Privadas' },
]

export function EmpresasListColumn({
  empresas,
  categorias,
  selectedId,
  onSelect,
  onNewEmpresa,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  selectedId: string | null
  onSelect: (id: string) => void
  onNewEmpresa: () => void
}) {
  const [search, setSearch] = useState('')
  const [visibility, setVisibility] = useState<VisibilityFilterValue>('all')

  const categoryNamesById = useMemo(
    () => Object.fromEntries(categorias.map((c) => [c.id, c.name])),
    [categorias],
  )

  const filtered = useMemo(
    () =>
      filterEmpresas(
        empresas,
        search,
        visibility,
        new Set(),
        categoryNamesById,
      ),
    [empresas, search, visibility, categoryNamesById],
  )

  const groups = useMemo(
    () => groupEmpresasByCategoria(filtered, categorias),
    [filtered, categorias],
  )

  function toggleVisibility(value: 'shared' | 'private') {
    setVisibility((prev) => (prev === value ? 'all' : value))
  }

  function clearFilters() {
    setSearch('')
    setVisibility('all')
  }

  if (empresas.length === 0) {
    return (
      <div className="card overflow-hidden">
        <EmptyState
          title="Todavía no cargaste ninguna empresa"
          description="Navieras, despachantes, talleres, grúas, warehouses o subastas: todo entra acá."
          action={
            <button
              type="button"
              onClick={onNewEmpresa}
              className="btn btn-copper btn-sm"
            >
              <Plus size={14} /> Nueva empresa
            </button>
          }
        />
      </div>
    )
  }

  const countLabel =
    filtered.length === empresas.length
      ? `${empresas.length} empresa${empresas.length === 1 ? '' : 's'} en ${groups.length} rubro${groups.length === 1 ? '' : 's'}`
      : `${filtered.length} de ${empresas.length} empresas`

  return (
    <div className="card overflow-hidden">
      <div className="space-y-2.5 border-b border-(--color-line) p-3">
        <ListSearch
          value={search}
          onChange={setSearch}
          placeholder="Empresa, ciudad, teléfono, encargado…"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11.5px] text-(--color-ink-faint)">{countLabel}</p>
          <div className="flex items-center gap-1.5">
            {VISIBILITY_CHIPS.map((chip) => {
              const active = visibility === chip.value
              return (
                <button
                  key={chip.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleVisibility(chip.value)}
                  className={active ? 'badge badge-copper' : 'badge'}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-sm text-(--color-ink-soft)">
            {search.trim() !== ''
              ? `Sin resultados para «${search}».`
              : 'Ninguna empresa con estos filtros.'}
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="btn btn-ghost btn-sm mt-2"
          >
            {search.trim() !== '' ? 'Limpiar búsqueda' : 'Ver todas'}
          </button>
        </div>
      ) : (
        <div className="max-h-[calc(100vh-22rem)] overflow-y-auto">
          {groups.map((group) => (
            <div key={group.key}>
              <GrupoHeader
                name={group.name}
                color={group.color}
                count={group.count}
              />
              {group.empresas.map((empresa) => (
                <EmpresaRow
                  key={`${group.key}:${empresa.id}`}
                  empresa={empresa}
                  color={group.color}
                  selected={empresa.id === selectedId}
                  onClick={() => onSelect(empresa.id)}
                />
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
