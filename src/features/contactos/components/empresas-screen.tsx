'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { HelpCircle, Plus } from 'lucide-react'
import { useConfirm } from '@/components/ui/use-confirm'
import { EmptyState } from '@/components/ui/ui'
import { ListSearch } from '@/components/ui/list-search'
import { useMediaQuery } from '@/hooks/use-media-query'
import { useUrlState } from '@/hooks/use-url-state'
import {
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
import { EmpresasCardList } from './empresas-card-list'
import { EmpresasListColumn } from './empresas-list'
import { EmpresaFicha } from './empresa-ficha'
import { ComoFuncionaPanel } from './como-funciona-panel'
import { EmpresaFormDrawer, type EmpresaFormState } from './empresa-form-drawer'

const VISIBILITY_CHIPS: { value: 'shared' | 'private'; label: string }[] = [
  { value: 'shared', label: 'Compartidas' },
  { value: 'private', label: 'Privadas' },
]

/** Área táctil de 44px+ sobre un texto/ícono más chico (acá, 20px de alto)
 * — mismo recurso que ya usa `quote-card.tsx` (`ICON_BUTTON_CLASS`) para no
 * agrandar visualmente un control que ya tiene el tamaño que quiere el
 * diseño. Solo para controles AISLADOS: dos vecinos con este mismo truco se
 * solaparían en el hueco entre ambos. */
const TAP_AREA_CLASS =
  "relative after:absolute after:-inset-4 after:content-['']"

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
    // Una empresa que es proveedor de compras de repuestos NO se borra (B8): el
    // historial de compras no pierde en silencio a quién se le compró. Se dice acá,
    // antes de confirmar, con la cuenta; la base lo vuelve a frenar.
    if (usage && usage.partPurchases > 0) {
      setDeleteError(
        `No se puede eliminar «${empresa.name}»: es el proveedor de ${usage.partPurchases} compra(s) de repuestos. Cambiá el proveedor de esas compras antes (lo hace quien administra los costos de repuestos): así el historial de compras no pierde a quién se le compró.`,
      )
      return
    }
    setDeleteError(null)
    const message = usage
      ? `Se eliminará «${empresa.name}» y sus ${usage.contactPeople} persona(s) asociada(s). ${usage.vehicleExpenses} gasto(s), ${usage.vehicleTransport} ficha(s) de transporte de vehículo, ${usage.partItems} repuesto(s), ${usage.partQuotes} cotización(es) de repuestos y cualquier otro registro operativo relacionado quedarán sin este contacto.${
          usage.flowOffers > 0
            ? ` Se ofrece como naviera en ${usage.flowOffers} flujo(s): sale de esa oferta, y si era la única de una lista, ese selector vuelve a ofrecer todas las navieras.`
            : ''
        } Esta acción no se puede deshacer.`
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
          // El valor CRUDO de la URL, sin el fallback a "primera del primer
          // rubro": ese fallback es para que la ficha de escritorio nunca
          // esté en blanco, pero en móvil forzaría la ficha abierta sola en
          // la primera visita, sin haber tocado nada.
          selectedEmpresaId={selectedEmpresaId}
          onSelect={setSelectedEmpresaId}
          onNewEmpresa={() => setFormState({ mode: 'create' })}
          onEdit={(empresa) => setFormState({ mode: 'edit', empresa })}
          onToggleVisibility={handleToggleVisibility}
          onDelete={handleDeleteClick}
          onFetchUsage={onFetchUsage}
          onCreatePersona={onCreatePersona}
          onUpdatePersona={onUpdatePersona}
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
        onFetchPersonas={onFetchPersonas}
        onCreatePersona={onCreatePersona}
        onUpdatePersona={onUpdatePersona}
        onDeletePersona={onDeletePersona}
      />
    </div>
  )
}

/**
 * Lista y ficha se apilan y se navega entre ellas — nunca conviven como en
 * escritorio. Sin `?empresa=`, la lista ocupa toda la pantalla (buscador,
 * chips de visibilidad, contador y grupos por rubro); al elegir una fila se
 * muestra la ficha completa con un "← Empresas" que la cierra. El botón
 * "atrás" del navegador hace lo mismo: lo da gratis `useUrlState` con
 * `history: 'push'` (mismo hook que ya usa escritorio para `?empresa=`).
 *
 * El drawer de consulta (`empresa-drawer/`) se borró: tocar una fila ya no lo
 * abre, lleva a la ficha. El de alta/edición (`EmpresaFormDrawer`,
 * `PersonaFormModal`) sigue intacto y se sigue usando tal cual.
 */
function MobileEmpresas({
  empresas,
  categorias,
  selectedEmpresaId,
  onSelect,
  onNewEmpresa,
  onEdit,
  onToggleVisibility,
  onDelete,
  onFetchUsage,
  onCreatePersona,
  onUpdatePersona,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
  selectedEmpresaId: string | null
  onSelect: (id: string | null) => void
  onNewEmpresa: () => void
  onEdit: (empresa: EmpresaWithCategories) => void
  onToggleVisibility: (empresa: EmpresaWithCategories) => void
  onDelete: (empresa: EmpresaWithCategories) => void
  onFetchUsage: (companyId: string) => Promise<EmpresaUsageResult>
  onCreatePersona: (
    companyId: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
  onUpdatePersona: (
    id: string,
    formData: FormData,
  ) => Promise<PersonaActionResult>
}) {
  if (selectedEmpresaId) {
    const selectedEmpresa =
      empresas.find((e) => e.id === selectedEmpresaId) ?? null

    return (
      <div className="space-y-3.5">
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`inline-flex items-center gap-1.5 text-sm text-(--color-ink-soft) hover:text-(--color-copper) ${TAP_AREA_CLASS}`}
        >
          <span aria-hidden>←</span> Empresas
        </button>

        {selectedEmpresa ? (
          <EmpresaFicha
            key={selectedEmpresa.id}
            empresa={selectedEmpresa}
            categorias={categorias}
            onEdit={() => onEdit(selectedEmpresa)}
            onToggleVisibility={() => onToggleVisibility(selectedEmpresa)}
            onDelete={() => onDelete(selectedEmpresa)}
            onFetchUsage={onFetchUsage}
            onCreatePersona={onCreatePersona}
            onUpdatePersona={onUpdatePersona}
          />
        ) : (
          <div className="card overflow-hidden">
            <EmptyState
              title="No encontramos esa empresa"
              description="Puede haberse borrado, o ser privada de otra persona."
            />
          </div>
        )}
      </div>
    )
  }

  return (
    <MobileEmpresasList
      empresas={empresas}
      categorias={categorias}
      onSelect={onSelect}
      onNewEmpresa={onNewEmpresa}
    />
  )
}

function MobileEmpresasList({
  empresas,
  categorias,
  onSelect,
  onNewEmpresa,
}: {
  empresas: EmpresaWithCategories[]
  categorias: ContactCategory[]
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

  function toggleVisibility(value: 'shared' | 'private') {
    setVisibility((prev) => (prev === value ? 'all' : value))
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
              className="btn btn-copper h-11"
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
      ? `${empresas.length} empresa${empresas.length === 1 ? '' : 's'}`
      : `${filtered.length} de ${empresas.length} empresas`

  return (
    <div className="space-y-3.5">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onNewEmpresa}
          className="btn btn-copper h-11"
        >
          <Plus size={14} /> Nueva empresa
        </button>
      </div>

      <ListSearch
        value={search}
        onChange={setSearch}
        placeholder="Empresa, ciudad, teléfono, encargado…"
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12.5px] text-(--color-ink-faint)">{countLabel}</p>
        <div className="flex items-center gap-1.5">
          {VISIBILITY_CHIPS.map((chip) => {
            const active = visibility === chip.value
            return (
              <button
                key={chip.value}
                type="button"
                aria-pressed={active}
                onClick={() => toggleVisibility(chip.value)}
                className={`min-h-11 ${active ? 'badge badge-copper' : 'badge'}`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-(--color-line-strong) p-8 text-center">
          <p className="text-sm text-(--color-ink-soft)">
            {search.trim() !== ''
              ? `Sin resultados para «${search}».`
              : 'Ninguna empresa con estos filtros.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('')
              setVisibility('all')
            }}
            className="btn btn-ghost btn-sm mt-2"
          >
            {search.trim() !== '' ? 'Limpiar búsqueda' : 'Ver todas'}
          </button>
        </div>
      ) : (
        <EmpresasCardList
          empresas={filtered}
          categorias={categorias}
          onRowClick={onSelect}
        />
      )}
    </div>
  )
}
