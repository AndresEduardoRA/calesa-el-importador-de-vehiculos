'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Paginación simple con estado 100% local (sin URL) — para listas paginadas
 * dentro de un drawer/tab, donde `PaginationBar` (acoplado a `<Link>`/rutas)
 * no aplica.
 */
export function SimplePagination({
  page,
  totalPages,
  onChange,
}: {
  page: number
  totalPages: number
  onChange: (page: number) => void
}) {
  if (totalPages <= 1) {
    return null
  }
  return (
    <div className="flex items-center justify-between pt-1">
      <button
        type="button"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        className="btn btn-ghost btn-sm gap-1 text-xs disabled:opacity-40"
      >
        <ChevronLeft size={13} /> Anterior
      </button>
      <span className="text-xs text-(--color-ink-faint)">
        Página {page} de {totalPages}
      </span>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        className="btn btn-ghost btn-sm gap-1 text-xs disabled:opacity-40"
      >
        Siguiente <ChevronRight size={13} />
      </button>
    </div>
  )
}
