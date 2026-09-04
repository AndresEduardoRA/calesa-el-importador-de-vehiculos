'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2, Plus } from 'lucide-react'
import { DataTable, type Column } from '@/components/ui/table'
import { Switch } from '@/components/ui/switch'
import { categoryColor } from '@/features/contactos/lib/category-colors'
import type { CategoriaActionResult } from '@/features/contactos/actions/categoria-actions'
import type { CategoriaWithCounts } from '@/features/contactos/queries/categorias'

function CategoriaNombreCell({
  categoria,
}: {
  categoria: CategoriaWithCounts
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-[3px]"
        style={{ background: categoryColor(categoria.name) }}
      />
      <span className="truncate text-[13.5px] font-medium">
        {categoria.name}
      </span>
    </div>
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

export function CategoriasScreen({
  categorias,
  onCreate,
  onSetActive,
}: {
  categorias: CategoriaWithCounts[]
  onCreate: (formData: FormData) => Promise<CategoriaActionResult>
  onSetActive: (id: string, isActive: boolean) => Promise<CategoriaActionResult>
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
      key: 'empresas',
      header: 'Empresas',
      variant: 'mono',
      className: 'w-[96px]',
      cell: (c) => c.companyCount,
    },
    {
      key: 'personas',
      header: 'Personas',
      variant: 'mono',
      className: 'w-[96px]',
      cell: (c) => c.personCount,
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
        borrar las asignaciones existentes.
      </p>
      <div className="overflow-hidden rounded-2xl border border-(--color-line)">
        <DataTable columns={columns} rows={categorias} rowKey={(c) => c.id} />
        <div className="border-t border-(--color-line)">
          <CategoriaCreateRow onCreate={onCreate} />
        </div>
      </div>
    </div>
  )
}
