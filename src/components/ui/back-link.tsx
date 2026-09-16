'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'

/**
 * Vuelve a la página anterior del historial (preserva los filtros de la URL
 * de origen, incluidos los que gobierna nuqs). Cae a `href` cuando no hay
 * historial propio — llegada directa, recarga o enlace externo — porque ahí
 * `router.back()` no tiene adónde volver.
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  const router = useRouter()

  const handleClick = (e: React.MouseEvent) => {
    // Deja pasar clicks modificados (nueva pestaña, nueva ventana) sin tocar
    // el historial de esta pestaña.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return
    }
    if (window.history.length > 1) {
      e.preventDefault()
      router.back()
    }
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      className="relative inline-flex items-center gap-1.5 text-sm text-[var(--color-ink-soft)] after:absolute after:-inset-4 after:content-[''] hover:text-[var(--color-copper)]"
    >
      <span aria-hidden>←</span> {label}
    </Link>
  )
}
