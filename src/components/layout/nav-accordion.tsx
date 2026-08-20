'use client'

import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { isNavItemActive, type NavItem } from '@/lib/layout/nav'
import { CollapsedTooltip } from '@/components/layout/collapsed-tooltip'
import { navLinkClass } from '@/components/layout/nav-link-class'
import { cn } from '@/lib/utils'

interface NavAccordionProps {
  /** Item con `children`; el caller ya verificó que los tiene. */
  item: NavItem
  subItems: NavItem[]
  pathname: string
  search: string
  collapsed?: boolean
  /** El drawer móvil lo usa para cerrarse al navegar. */
  onNavigate?: () => void
}

/**
 * Item de nav expandible. Usa `<details>/<summary>` nativo —el mismo idioma que
 * `ui/accordion-section` y `ui/filters/filter-group`— así que no necesita
 * estado: el navegador lo maneja y `open` solo fija el estado inicial (abierto
 * si la ruta activa está adentro).
 *
 * En el sidebar comprimido no hay ancho para un submenú, así que los hijos se
 * aplanan a links de solo icono con tooltip; no hay flyout.
 */
export function NavAccordion({
  item,
  subItems,
  pathname,
  search,
  collapsed = false,
  onNavigate,
}: NavAccordionProps) {
  const activeChild = subItems.some((c) =>
    isNavItemActive(c.href, pathname, search),
  )

  if (collapsed) {
    return (
      <ul className="space-y-1.5">
        {subItems.map((child) => (
          <li key={child.href}>
            <CollapsedTooltip label={`${item.label} · ${child.label}`}>
              {(handlers) => (
                <Link
                  href={child.href}
                  {...(onNavigate ? { onClick: onNavigate } : {})}
                  className={navLinkClass({
                    active: isNavItemActive(child.href, pathname, search),
                    collapsed: true,
                  })}
                  {...handlers}
                >
                  <child.icon size={20} className="shrink-0" />
                </Link>
              )}
            </CollapsedTooltip>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <details open={activeChild} className="group">
      <summary
        className={cn(
          navLinkClass({ active: activeChild }),
          'cursor-pointer list-none [&::-webkit-details-marker]:hidden',
        )}
      >
        <item.icon size={20} className="shrink-0" />
        {item.label}
        <ChevronDown
          size={16}
          className="ml-auto shrink-0 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>

      <ul className="mt-1.5 ml-4 space-y-1 border-l border-(--color-line) pl-2">
        {subItems.map((child) => (
          <li key={child.href}>
            <Link
              href={child.href}
              {...(onNavigate ? { onClick: onNavigate } : {})}
              className={navLinkClass({
                active: isNavItemActive(child.href, pathname, search),
                nested: true,
              })}
            >
              <child.icon size={16} className="shrink-0" />
              {child.label}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
