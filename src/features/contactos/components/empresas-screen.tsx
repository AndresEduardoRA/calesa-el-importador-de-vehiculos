'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { HelpCircle, Plus } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { EmptyState } from '@/components/ui/ui'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useUrlState } from '@/hooks/use-url-state'
import {
  countEmpresas,
  filterEmpresas,
  type VisibilityFilterValue,
} from '@/features/contactos/lib/contactos-filters'
import { groupEmpresasByCategoria } from '@/features/contactos/lib/group-empresas'
import type {
  EmpresaActionResult,
  EmpresaUsageResult,
} from '@/features/contactos/actions/empresa-actions'
import type {
  PersonaActionResult,
  PersonasListResult,
} from '@/features/contactos/actions/persona-actions'
import type { EmpresaWithCategories } from '@/features/contactos/queries/empresas'
import type {
  ContactCategory,
  ContactCompanyVisibility,
} from '@/types/database'
import { EmpresasFilters } from './empresas-filters'
import { EmpresasCardList } from './empresas-card-list'
import { EmpresaDrawer } from './empresa-drawer'
import { EmpresasListColumn } from './empresas-list'
import { EmpresaFicha } from './empresa-ficha'
import { ComoFuncionaPanel } from './como-funciona-panel'
import { EmpresaFormDrawer, type EmpresaFormState } from './empresa-form-drawer'

export function EmpresasScreen({
  empresas,
  categorias,
  onCreate,
  onUpdate,
  onDelete,
  onToggleVisibility,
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
  onToggleVisibility: (
    id: string,
    visibility: ContactCompanyVisibility,
  ) => Promise<EmpresaActionResult>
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

  // `categorias` trae activas e inactivas (para que el badge de una empresa
  // ya guardada no desaparezca si su categoría se desactiva después). Los
  // selectores —el formulario de alta/edición— sí deben mostrar solo las
  // activas.
  const activeCategorias = useMemo(
    () => categorias.filter((c) => c.is_active),
    [categorias],
  )

  const [formState, setFormState] = useState<EmpresaFormState | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Compartido por el móvil (legacy, sin cambios) y el escritorio (`1b`): la
  // selección vive en la URL para que sobreviva al refresh y sea compartible.
  const [selectedEmpresaId, setSelectedEmpresaId] = useUrlState('empresa', {
    history: 'push',
  })

  // Sin `?empresa=`, se selecciona la primera del primer rubro — se deriva
  // sobre la lista COMPLETA (no la filtrada por búsqueda), y no se escribe:
  // escribirla haría un `push` al historial en cada entrada a la pantalla.
  const defaultGroups = useMemo(
    () => groupEmpresasByCategoria(empresas, categorias),
    [empresas, categorias],
  )
  const defaultEmpresaId = defaultGroups[0]?.empresas[0]?.id ?? null
  const effectiveSelectedId = selectedEmpresaId ?? defaultEmpresaId

  // Se busca en `empresas` (la lista completa), no en lo que el buscador de
  // la columna izquierda deje ver: si la búsqueda excluye a la seleccionada,
  // la ficha no cambia.
  const selectedEmpresa =
    empresas.find((e) => e.id === effectiveSelectedId) ?? null

  const [helpOpen, setHelpOpen] = useState(false)

  async function handleCreate(formData: FormData) {
    const res = await onCreate(formData)
    if (res.ok && res.empresaId) {
      setSelectedEmpresaId(res.empresaId)
    }
    return res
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
    if (effectiveSelectedId === empresa.id) {
      setSelectedEmpresaId(null)
    }
    router.refresh()
  }

  async function handleToggleVisibility(empresa: EmpresaWithCategories) {
    const next: ContactCompanyVisibility =
      empresa.visibility === 'private' ? 'shared' : 'private'
    const res = await onToggleVisibility(empresa.id, next)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      next === 'shared'
        ? 'Empresa compartida con el equipo'
        : 'Empresa pasada a privada',
    )
    router.refresh()
  }

  return (
    <div className="space-y-4">
      {deleteError && (
        <p role="alert" className="text-sm text-(--color-rust)">
          {deleteError}
        </p>
      )}

      {confirmDialog}

      {isMobile ? (
        <MobileEmpresas
          empresas={empresas}
          categorias={categorias}
          activeCategorias={activeCategorias}
          // El valor CRUDO de la URL, sin el fallback a "primera del primer
          // rubro": ese fallback es para que la ficha de escritorio nunca
          // esté en blanco, pero en móvil forzaría el drawer abierto solo.
          selectedEmpresaId={selectedEmpresaId}
          onSelect={setSelectedEmpresaId}
          onNewEmpresa={() => setFormState({ mode: 'create' })}
          onEdit={(empresa) => setFormState({ mode: 'edit', empresa })}
          onDelete={handleDeleteClick}
          onFetchUsage={onFetchUsage}
          onFetchPersonas={onFetchPersonas}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
          onDeletePersona={onDeletePersona}
        />
      ) : (
        <>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setHelpOpen((v) => !v)}
              className="btn btn-ghost btn-sm"
            >
              <HelpCircle size={15} /> ¿Cómo funciona?
            </button>
            <button
              type="button"
              onClick={() => setFormState({ mode: 'create' })}
              className="btn btn-copper btn-sm"
            >
              <Plus size={15} /> Nueva empresa
            </button>
          </div>

          <div className="grid grid-cols-[400px_minmax(0,1fr)] items-start gap-5">
            <EmpresasListColumn
              empresas={empresas}
              categorias={categorias}
              selectedId={effectiveSelectedId}
              onSelect={setSelectedEmpresaId}
              onNewEmpresa={() => setFormState({ mode: 'create' })}
            />

            <div className="flex min-w-0 flex-col gap-3.5">
              {helpOpen && (
                <ComoFuncionaPanel onClose={() => setHelpOpen(false)} />
              )}

              {selectedEmpresa ? (
                <EmpresaFicha
                  key={selectedEmpresa.id}
                  empresa={selectedEmpresa}
                  categorias={categorias}
                  onEdit={() =>
                    setFormState({ mode: 'edit', empresa: selectedEmpresa })
                  }
                  onToggleVisibility={() =>
                    handleToggleVisibility(selectedEmpresa)
                  }
                  onDelete={() => handleDeleteClick(selectedEmpresa)}
                  onFetchUsage={onFetchUsage}
                  onCreatePersona={onCreatePersona}
                  onUpdatePersona={onUpdatePersona}
                />
              ) : (
                <div className="card overflow-hidden">
                  <EmptyState
                    title={
                      effectiveSelectedId
                        ? 'No encontramos esa empresa'
                        : 'Elegí una empresa de la izquierda'
                    }
                    description={
                      effectiveSelectedId
                        ? 'Puede haberse borrado, o ser privada de otra persona.'
                        : 'Al elegir una, tenés acá su teléfono, sus encargados y dónde se la usó.'
                    }
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <EmpresaFormDrawer
        state={formState}
        categorias={activeCategorias}
        onClose={() => setFormState(null)}
        onCreate={handleCreate}
        onUpdate={onUpdate}
      />
    </div>
  )
}

/**
 * El camino de teléfono queda tal cual funcionaba antes del rediseño — es la
 * pantalla de móvil, y va en un prompt aparte (`docs/rediseno/contactos-plan.md`,
 * pregunta 6). `EmpresasTable` sí se borró: era exclusiva del camino de
 * escritorio que la ficha reemplaza.
 */
function MobileEmpresas({
  empresas,
  categorias,
  activeCategorias,
  selectedEmpresaId,
  onSelect,
  onNewEmpresa,
  onEdit,
  onDelete,
  onFetchUsage,
  onFetchPersonas,
  onCreatePersona,
  onUpdatePersona,
  onDeletePersona,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  activeCategorias: ContactCategory[]
  selectedEmpresaId: string | null
  onSelect: (id: string | null) => void
  onNewEmpresa: () => void
  onEdit: (empresa: EmpresaWithCategories) => void
  onDelete: (empresa: EmpresaWithCategories) => void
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
  const [search, setSearch] = useState('')
  const [visibility, setVisibility] = useState<VisibilityFilterValue>('all')
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<Set<string>>(
    new Set(),
  )

  const filtered = useMemo(
    () => filterEmpresas(empresas, search, visibility, selectedCategoryIds),
    [empresas, search, visibility, selectedCategoryIds],
  )
  const counts = useMemo(() => countEmpresas(empresas), [empresas])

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

  const emptyReason: 'search' | 'filter' | null =
    filtered.length > 0 ? null : search.trim() !== '' ? 'search' : 'filter'

  return (
    <>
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
          onClick={onNewEmpresa}
          className="btn btn-copper shrink-0"
        >
          <Plus size={14} /> Nueva empresa
        </button>
      </div>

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
      ) : (
        <EmpresasCardList
          rows={filtered}
          categorias={categorias}
          onRowClick={onSelect}
        />
      )}

      <EmpresaDrawer
        empresa={selectedEmpresa}
        categorias={categorias}
        onClose={() => onSelect(null)}
        onEdit={onEdit}
        onDelete={onDelete}
        onFetchUsage={onFetchUsage}
        onFetchPersonas={onFetchPersonas}
        onCreatePersona={onCreatePersona}
        onUpdatePersona={onUpdatePersona}
        onDeletePersona={onDeletePersona}
      />
    </>
  )
}
