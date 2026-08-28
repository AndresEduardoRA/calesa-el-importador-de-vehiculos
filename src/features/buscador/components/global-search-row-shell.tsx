'use client'

import Link from 'next/link'
import { ImageOff } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Wrapper presentacional compartido por las 4 filas de resultado y por la
 * fila promovida. Centraliza el contrato DOM que necesita la navegación por
 * teclado: `id={rowId}` es el mismo id que arma `flatten-navigable-rows.ts`,
 * y es lo que `aria-activedescendant` del input referencia.
 */
export function GlobalSearchRowShell({
  rowId,
  href,
  active,
  imageUrl,
  icon,
  title,
  subtitle,
  typeLabel,
  onNavigate,
}: {
  rowId: string
  href: string
  active: boolean
  /** Foto del resultado, si tiene. */
  imageUrl?: string | null
  /** Ícono de respaldo cuando no hay foto (o la entidad no tiene fotos). */
  icon: React.ReactNode
  title: string
  subtitle?: React.ReactNode
  /** Chip de tipo ("Lead", "Vehículo"…), solo lo usa la fila promovida. */
  typeLabel?: string
  onNavigate: () => void
}) {
  return (
    <Link
      id={rowId}
      href={href}
      role="option"
      aria-selected={active}
      onClick={onNavigate}
      className={cn(
        'flex items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        active ? 'bg-(--color-surface-2)' : 'hover:bg-(--color-surface-2)',
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-(--color-surface-2) text-(--color-ink-faint)">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          icon
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          {typeLabel && (
            <span className="shrink-0 rounded-full border border-(--color-line-strong) px-1.5 py-0.5 text-[10px] font-medium uppercase text-(--color-ink-faint)">
              {typeLabel}
            </span>
          )}
          <span className="truncate text-sm font-medium">{title}</span>
        </span>
        {subtitle && (
          <span className="block truncate text-xs text-(--color-ink-faint)">
            {subtitle}
          </span>
        )}
      </span>
    </Link>
  )
}

/** Ícono de respaldo genérico para filas sin foto y sin ícono propio. */
export function GlobalSearchImageFallback() {
  return <ImageOff size={16} />
}
