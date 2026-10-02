'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { navLinkClass } from '@/components/layout/nav-link-class'
import { isPartsNavActive, visiblePartsNav } from '../../lib/parts-nav'

/**
 * Los grupos de la sección con sus items. Lo comparten el `<aside>` de
 * escritorio y el cajón de móvil, así que el estado activo tiene un solo
 * lugar.
 *
 * Recibe los **permisos** (strings) y no los grupos: cada item lleva su ícono
 * como componente (`LucideIcon`), que no cruza la frontera Server → Client
 * como prop — Next lo rechaza con «Functions cannot be passed directly to
 * Client Components». `PARTS_NAV` se importa acá, del lado cliente, igual que
 * hace `LogisticsNavList`.
 */
export function PartsNavList({
  permissions,
  onNavigate,
}: {
  /** Los permisos efectivos del usuario (ya intersectados con la perspectiva). */
  permissions: readonly string[]
  /** Cerrar el cajón al navegar. Solo lo pasa el móvil. */
  onNavigate?: (() => void) | undefined
}) {
  const pathname = usePathname()
  const groups = visiblePartsNav(permissions)

  return (
    <>
      {groups.map((group) => (
        <div key={group.label} className="mb-5 last:mb-0">
          <p className="mb-2 px-2 text-[10px] font-semibold tracking-[0.11em] text-(--color-ink-faint) uppercase">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isPartsNavActive(item.href, pathname)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    {...(onNavigate ? { onClick: onNavigate } : {})}
                    aria-current={active ? 'page' : undefined}
                    className={navLinkClass({ active })}
                  >
                    <item.icon size={17} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate text-[13px]">
                      {item.label}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </>
  )
}
