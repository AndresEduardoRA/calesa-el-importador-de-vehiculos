'use client'

import { useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  perspectiveLabel,
  type PerspectiveOption,
} from '@/lib/layout/perspective-shared'
import { setPerspective } from '@/lib/layout/perspective-actions'

/**
 * Ruta de inicio de una perspectiva. Las tres tienen panel propio en
 * `/dashboard` (ver `app/(dashboard)/dashboard/page.tsx`); un rol aditivo sin
 * vista propia cae a `/leads`, el lado menos privilegiado, igual que en
 * `visibleNav()`.
 */
function homeFor(roleKey: string): string {
  return roleKey === 'admin' || roleKey === 'owner' || roleKey === 'advisor'
    ? '/dashboard'
    : '/leads'
}

/**
 * Cicla entre las perspectivas disponibles. Antes eran los roles del retículo
 * hardcodeado `ALLOWED`; desde la Fase 3 del RBAC son **los roles que el
 * usuario domina**, calculados en SQL (`my_role_context().is_selectable`).
 * Con el seed vigente es exactamente el mismo conjunto para cada rol.
 */
export function PerspectiveSwitcher({
  current,
  allowed,
  collapsed = false,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
}: {
  /** `roles.key` de la perspectiva activa. */
  current: string
  /** Roles que el usuario domina, de menor a mayor alcance. */
  allowed: PerspectiveOption[]
  collapsed?: boolean
  onMouseEnter?: (event: React.MouseEvent<HTMLElement>) => void
  onMouseLeave?: (event: React.MouseEvent<HTMLElement>) => void
  onFocus?: (event: React.FocusEvent<HTMLElement>) => void
  onBlur?: (event: React.FocusEvent<HTMLElement>) => void
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()

  // Advisor (o cualquier rol con una sola perspectiva) no ve el switcher.
  if (allowed.length <= 1) {
    return null
  }

  const currentIndex = allowed.findIndex((a) => a.key === current)
  const label = perspectiveLabel(
    allowed[currentIndex] ?? { key: current, name: current },
  )

  function cycle() {
    const next = allowed[(currentIndex + 1) % allowed.length]
    if (!next) {
      return
    }
    // Si estoy parado en el inicio de la perspectiva actual, la nueva me lleva
    // al suyo: /dashboard → /leads al pasar a asesor, y /leads → /dashboard al
    // volver. En cualquier otra ruta no se navega —cambiar de perspectiva no
    // debería sacarme de lo que estoy mirando—, solo se refresca.
    const dest =
      pathname === homeFor(current) && homeFor(next.key) !== pathname
        ? homeFor(next.key)
        : null

    startTransition(async () => {
      await setPerspective(next.key)
      if (dest) {
        router.push(dest)
      }
      // Aun navegando: la cookie cambió y el resto del chrome (nav, campanita)
      // se renderiza con la perspectiva vieja hasta que se revalide.
      router.refresh()
    })
  }

  return (
    <button
      type="button"
      onClick={cycle}
      disabled={pending}
      aria-label={`Cambiar perspectiva (actual: ${label})`}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      className={cn(
        'mb-6 flex w-full items-center justify-center gap-2 rounded-lg border border-(--color-line) bg-(--color-surface-2) px-3 py-2 text-xs font-medium text-(--color-ink-soft) transition-colors hover:text-(--color-ink)',
        collapsed && 'px-0',
        pending && 'opacity-60',
      )}
    >
      <RefreshCw
        size={14}
        className={cn('shrink-0', pending && 'animate-spin')}
      />
      {!collapsed && <span className="truncate">{label}</span>}
    </button>
  )
}
