'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/ui/table'
import { EmptyState } from '@/components/ui/ui'
import { Switch } from '@/components/ui/switch'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import {
  CONTACT_CATEGORY_PURPOSE_LABEL,
  CONTACT_CATEGORY_PURPOSE_VALUES,
  type ContactCategoryPurposeKey,
} from '@/features/contactos/lib/contact-category-purpose'
import type { CategoriaActionResult } from '@/features/contactos/actions/categoria-actions'
import type { CategoriaWithCounts } from '@/features/contactos/queries/categorias'

const CANT_EDIT_REASON = 'Necesitás permiso para editar categorías.'

/** Mismo punto —tamaño, forma y color— que `GrupoHeader` en la lista de
 * empresas: es el mismo dato (color de rubro) y no puede tratarse distinto
 * en dos pantallas de la misma feature. */
function CategoriaNombreCell({
  categoria,
}: {
  categoria: CategoriaWithCounts
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: categoryColor(categoria.name) }}
      />
      <span className="truncate text-[13.5px] font-medium">
        {categoria.name}
      </span>
    </div>
  )
}

/** Mismo tratamiento que los conteos de `DondeAparecePanel`: el cero es
 * información («esta categoría todavía no se usó»), no un dato roto — se
 * muestra atenuado en vez de con el mismo peso que un conteo real. */
function CountCell({ value }: { value: number }) {
  return (
    <span
      className={value > 0 ? 'text-(--color-ink)' : 'text-(--color-ink-faint)'}
    >
      {value}
    </span>
  )
}

function CategoriaCreateRow({
  onCreate,
}: {
  onCreate: (formData: FormData) => Promise<CategoriaActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(formData: FormData) {
    setBusy(true)
    setError(null)
    const res = await onCreate(formData)
    setBusy(false)
    if (res.error) {
      setError(res.error)
      return
    }
    router.refresh()
  }

  return (
    <form
      action={handleSubmit}
      className="flex flex-wrap items-center gap-2.5 px-4 py-3"
    >
      <input
        name="name"
        required
        placeholder="Nombre de la categoría"
        aria-label="Nombre de la categoría"
        className="input w-full sm:w-60"
      />
      <input
        name="description"
        placeholder="Descripción (opcional)"
        aria-label="Descripción (opcional)"
        className="input min-w-0 flex-1"
      />
      <button type="submit" disabled={busy} className="btn btn-ghost shrink-0">
        {busy ? (
          <Loader2 size={14} className="animate-spin" />
        ) : (
          <Plus size={14} />
        )}
        Agregar
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-(--color-rust)">
          {error}
        </p>
      )}
    </form>
  )
}

/** «Se usa como» (§3.3): el propósito cableado por código que alimenta un
 * selector (naviera, taller…). `canEdit = false` lo deja de solo lectura —
 * hoy siempre es `true` (ver docs/DECISIONES.md, 2026-10-01): la pantalla
 * entera ya está detrás de `requireRole('admin','owner')` con la misma RLS
 * simétrica, así que no hay hoy ningún visitante real sin permiso de
 * edición. El prop queda listo para cuando una RBAC más granular toque
 * contactos, en vez de asumir "si lo ves, lo editás" adentro del control. */
function CategoriaPurposeSelect({
  categoria,
  canEdit,
  onSetPurpose,
}: {
  categoria: CategoriaWithCounts
  canEdit: boolean
  onSetPurpose: (
    id: string,
    purposeKey: ContactCategoryPurposeKey | null,
  ) => Promise<CategoriaActionResult>
}) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function handleChange(value: string) {
    const next = (value || null) as ContactCategoryPurposeKey | null
    setBusy(true)
    const res = await onSetPurpose(categoria.id, next)
    setBusy(false)
    if (res.error) {
      toast.error(res.error)
      return
    }
    toast.success(
      next
        ? `"${categoria.name}" marcada como ${CONTACT_CATEGORY_PURPOSE_LABEL[next]}`
        : `"${categoria.name}" desmarcada`,
    )
    router.refresh()
  }

  return (
    <select
      value={categoria.purpose_key ?? ''}
      disabled={!canEdit || busy}
      onChange={(e) => handleChange(e.target.value)}
      {...(!canEdit ? { title: CANT_EDIT_REASON } : {})}
      aria-label={`Se usa como: ${categoria.name}`}
      className="select w-full py-1.5 text-[12.5px] disabled:opacity-60"
    >
      <option value="">—</option>
      {CONTACT_CATEGORY_PURPOSE_VALUES.map((key) => (
        <option key={key} value={key}>
          {CONTACT_CATEGORY_PURPOSE_LABEL[key]}
        </option>
      ))}
    </select>
  )
}

export function CategoriasScreen({
  categorias,
  canEdit,
  onCreate,
  onSetActive,
  onSetPurpose,
}: {
  categorias: CategoriaWithCounts[]
  /** Ver `CategoriaPurposeSelect`: hoy siempre `true`. */
  canEdit: boolean
  onCreate: (formData: FormData) => Promise<CategoriaActionResult>
  onSetActive: (id: string, isActive: boolean) => Promise<CategoriaActionResult>
  onSetPurpose: (
    id: string,
    purposeKey: ContactCategoryPurposeKey | null,
  ) => Promise<CategoriaActionResult>
}) {
  const router = useRouter()

  async function handleToggle(categoria: CategoriaWithCounts) {
    await onSetActive(categoria.id, !categoria.is_active)
    router.refresh()
  }

  const columns: Column<CategoriaWithCounts>[] = [
    {
      key: 'orden',
      header: 'Orden',
      variant: 'mono',
      className: 'w-[52px]',
      cell: (c) => c.sort_order,
    },
    {
      key: 'categoria',
      header: 'Categoría',
      cell: (c) => <CategoriaNombreCell categoria={c} />,
    },
    {
      key: 'descripcion',
      header: 'Descripción',
      truncate: true,
      cell: (c) => (
        <span className="text-[12.5px] text-(--color-ink-soft)">
          {c.description ?? '—'}
        </span>
      ),
    },
    {
      key: 'se-usa-como',
      header: 'Se usa como',
      className: 'w-[160px]',
      cell: (c) => (
        <CategoriaPurposeSelect
          categoria={c}
          canEdit={canEdit}
          onSetPurpose={onSetPurpose}
        />
      ),
    },
    {
      key: 'empresas',
      header: 'Empresas',
      variant: 'mono',
      className: 'w-[96px]',
      cell: (c) => <CountCell value={c.companyCount} />,
    },
    {
      key: 'personas',
      header: 'Personas',
      variant: 'mono',
      className: 'w-[96px]',
      cell: (c) => <CountCell value={c.personCount} />,
    },
    {
      key: 'activa',
      header: 'Activa',
      className: 'w-[72px]',
      cell: (c) => (
        <Switch
          checked={c.is_active}
          onChange={() => handleToggle(c)}
          ariaLabel={`Activar/desactivar ${c.name}`}
          size="sm"
        />
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <p className="max-w-[660px] text-[13px] text-(--color-ink-soft)">
        Catálogo compartido: las categorías etiquetan tanto a la empresa como a
        cada encargado. Desactivar una la saca de los selectores nuevos sin
        borrar las asignaciones existentes. «Se usa como» marca qué categoría
        alimenta un selector cableado por código (ej. Naviera): solo una
        categoría puede tener cada propósito a la vez.
      </p>
      <div className="card overflow-hidden">
        {categorias.length === 0 ? (
          <EmptyState
            title="Todavía no creaste ninguna categoría"
            description="Naviera, despachante, taller, grúa, warehouse o subasta: agregá la primera con el formulario de abajo."
          />
        ) : (
          <DataTable columns={columns} rows={categorias} rowKey={(c) => c.id} />
        )}
        <div className="border-t border-(--color-line)">
          <CategoriaCreateRow onCreate={onCreate} />
        </div>
      </div>
    </div>
  )
}
