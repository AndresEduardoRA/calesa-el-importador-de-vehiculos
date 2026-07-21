import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'

interface PaginationBarProps {
  page: number
  pageSize: number
  total: number
  searchParams: Record<string, string | undefined>
  basePath: string
  /** Nombre del query param de página (default: "page"). Permite varias
   *  paginaciones independientes en la misma ruta (ver FilterBar). */
  pageParam?: string
}

export function PaginationBar({
  page,
  pageSize,
  total,
  searchParams,
  basePath,
  pageParam = 'page',
}: PaginationBarProps) {
  const totalPages = Math.ceil(total / pageSize)
  if (totalPages <= 1) {
    return null
  }

  const buildUrl = (p: number) => {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(searchParams)) {
      if (v && k !== pageParam) {
        params.set(k, v)
      }
    }
    if (p > 1) {
      params.set(pageParam, String(p))
    }
    const qs = params.toString()
    return qs ? `${basePath}?${qs}` : basePath
  }

  const hasPrev = page > 1
  const hasNext = page < totalPages
  const from = Math.min((page - 1) * pageSize + 1, total)
  const to = Math.min(page * pageSize, total)

  const disabledCls =
    'btn btn-ghost btn-sm opacity-40 pointer-events-none select-none'
  const activeCls = 'btn btn-ghost btn-sm'

  return (
    <div className="flex items-center justify-between gap-4 py-2 text-sm">
      <p className="text-[var(--color-ink-faint)]">
        {from}–{to} de {total}
      </p>
      <div className="flex items-center gap-2">
        {hasPrev ? (
          <Link href={buildUrl(page - 1)} className={activeCls}>
            <ChevronLeft size={14} />
          </Link>
        ) : (
          <span className={disabledCls}>
            <ChevronLeft size={14} />
          </span>
        )}
        <span className="px-2 text-xs text-[var(--color-ink-soft)]">
          {page} / {totalPages}
        </span>
        {hasNext ? (
          <Link href={buildUrl(page + 1)} className={activeCls}>
            <ChevronRight size={14} />
          </Link>
        ) : (
          <span className={disabledCls}>
            <ChevronRight size={14} />
          </span>
        )}
      </div>
    </div>
  )
}
