'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { useMediaQuery } from '@/hooks/use-media-query'
import {
  countEmpresas,
  filterEmpresas,
  type VisibilityFilterValue,
} from '@/features/contactos/lib/contactos-filters'
import type {
  EmpresaActionResult,
  EmpresaUsageResult,
} from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type { ContactCategory } from '@/types/database'
import { EmpresasFilters } from './empresas-filters'
import { EmpresasTable } from './empresas-table'
import { EmpresasCardList } from './empresas-card-list'
import { EmpresaDrawer } from './empresa-drawer'
import { EmpresaFormDrawer, type EmpresaFormState } from './empresa-form-drawer'

export function EmpresasScreen({
  empresas,
  categorias,
  onCreate,
  onUpdate,
  onDelete,
  onFetchUsage,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  onCreate: (formData: FormData) => Promise<EmpresaActionResult>
  onUpdate: (id: string, formData: FormData) => Promise<EmpresaActionResult>
  onDelete: (id: string) => Promise<EmpresaActionResult>
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
  onFetchPersonas: (companyId: string) => Promise<PersonasListResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onDeletePersona: (id: string) => Promise<PersonaActionResult>
}) {
  const router = useRouter()
  const isMobile = useMediaQuery('(max-width: 767px)')
  const { confirm, dialog: confirmDialog } = useConfirm()

  const [search, setSearch] = useState('')
  const [visibility, setVisibility] = useState<VisibilityFilterValue>('all')
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    new Set(),
  )
  const [selectedEmpresaId, setSelectedEmpresaId] = useState<string | null>(
    null,
  )
  const [formState, setFormState] = useState<EmpresaFormState | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const filtered = useMemo(
    () => filterEmpresas(empresas, search, visibility, selectedCategoryIds),
    [empresas, search, visibility, selectedCategoryIds],
  )
  const counts = useMemo(() => countEmpresas(empresas), [empresas])

  // `categorias` trae activas e inactivas (para que el badge de una empresa
  // ya guardada no desaparezca si su categoría se desactiva después). Los
  // selectores —chips de filtro, formulario de alta/edición— sí deben
  // mostrar solo las activas.
  const activeCategorias = useMemo(
    () => categorias.filter((c) => c.is_active),
    [categorias],
  )

  // Se deriva de `empresas` (la lista completa), no de `filtered`: si la
  // búsqueda o los filtros excluyen a la empresa abierta, el drawer sigue
  // mostrándola.
  const selectedEmpresa =
    empresas.find((e) => e.id === selectedEmpresaId) ?? null

  function toggleCategory(id: string) {
    setSelectedCategoryIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  async function handleDeleteClick(empresa: EmpresaWithCategories) {
    const usageRes = await onFetchUsage(empresa.id)
    const usage = usageRes.usage
    const message = usage
      ? `Se eliminará «${empresa.name}» y sus ${usage.contactPeople} persona(s) asociada(s). ${usage.customsDeclarations} declaración(es) de aduana, ${usage.shipments} embarque(s) y ${usage.vehicleExpenses} gasto(s) quedarán sin este contacto. Esta acción no se puede deshacer.`
      : `Se eliminará «${empresa.name}». Esta acción no se puede deshacer.`

    const ok = await confirm(message, {
      title: 'Eliminar empresa',
      confirmLabel: 'Eliminar',
    })
    if (!ok) {
      return
    }
    setDeleteError(null)
    const res = await onDelete(empresa.id)
    if (res.error) {
      setDeleteError(res.error)
      return
    }
    if (selectedEmpresaId === empresa.id) {
      setSelectedEmpresaId(null)
    }
    router.refresh()
  }

  const emptyReason: 'search' | 'filter' | null =
    filtered.length > 0 ? null : search.trim() !== '' ? 'search' : 'filter'

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <EmpresasFilters
          search={search}
          onSearchChange={setSearch}
          visibility={visibility}
          onVisibilityChange={setVisibility}
          categorias={activeCategorias}
          selectedCategoryIds={selectedCategoryIds}
          onToggleCategory={toggleCategory}
          counts={counts}
        />
        <button
          type="button"
          onClick={() => setFormState({ mode: 'create' })}
          className="btn btn-copper shrink-0"
        >
          <Plus size={14} /> Nueva empresa
        </button>
      </div>

      {deleteError && (
        <p role="alert" className="text-sm text-(--color-rust)">
          {deleteError}
        </p>
      )}

      {emptyReason ? (
        <div className="rounded-2xl border border-dashed border-(--color-line-strong) p-8 text-center">
          <p className="text-sm text-(--color-ink-soft)">
            {emptyReason === 'search'
              ? `Sin resultados para «${search}».`
              : 'Ninguna empresa con estos filtros.'}
          </p>
          <button
            type="button"
            onClick={() => {
              if (emptyReason === 'search') {
                setSearch('')
              } else {
                setVisibility('all')
                setSelectedCategoryIds(new Set())
              }
            }}
            className="btn btn-ghost btn-sm mt-2"
          >
            {emptyReason === 'search' ? 'Limpiar búsqueda' : 'Ver todas'}
          </button>
        </div>
      ) : isMobile ? (
        <EmpresasCardList
          rows={filtered}
          categorias={categorias}
          onRowClick={setSelectedEmpresaId}
        />
      ) : (
        <EmpresasTable
          rows={filtered}
          categorias={categorias}
          onRowClick={setSelectedEmpresaId}
        />
      )}

      {confirmDialog}

      <EmpresaDrawer
        empresa={selectedEmpresa}
        categorias={categorias}
        onClose={() => setSelectedEmpresaId(null)}
        onEdit={(empresa) => setFormState({ mode: 'edit', empresa })}
        onDelete={handleDeleteClick}
        onFetchUsage={onFetchUsage}
        onFetchPersonas={onFetchPersonas}
        onCreatePersona={onCreatePersona}
        onUpdatePersona={onUpdatePersona}
        onDeletePersona={onDeletePersona}
      />

      <EmpresaFormDrawer
        state={formState}
        categorias={activeCategorias}
        onClose={() => setFormState(null)}
        onCreate={onCreate}
        onUpdate={onUpdate}
      />
    </div>
  )
}
