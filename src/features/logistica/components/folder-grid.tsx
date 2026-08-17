import Link from 'next/link'
import { Folder } from 'lucide-react'

export interface FolderGridItem {
  href: string
  label: string
  count: number
  /** Punto de color a la izquierda — mismo criterio que `StatePill`/las
   *  opciones de `FilterShell` (fase o, en el nivel 2, sin color propio). */
  color?: string | null | undefined
}

/**
 * Grilla de carpetas del explorador de `/logistica` (Fase 5): una tarjeta por
 * fase (raíz) o por embarque/declaración (nivel 2). Composición pura sobre
 * las clases ya existentes del proyecto (`card`, tokens `--color-*`) — no es
 * una primitiva visual nueva, es el mismo lenguaje que `FilterBar`/`StatePill`
 * aplicado a un layout de grilla.
 */
export function FolderGrid({ items }: { items: FolderGridItem[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="card flex items-center gap-3 p-4 hover:border-(--color-copper)"
        >
          <span
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
            style={{
              background: item.color
                ? `${item.color}1a`
                : 'var(--color-surface-2)',
              color: item.color ?? 'var(--color-ink-faint)',
            }}
          >
            <Folder size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{item.label}</p>
            <p className="text-xs text-(--color-ink-faint)">
              {item.count} vehículo{item.count === 1 ? '' : 's'}
            </p>
          </div>
        </Link>
      ))}
    </div>
  )
}
