'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { navLinkClass } from '@/components/layout/nav-link-class'
import {
  isLogisticsNavActive,
  visibleLogisticsNav,
  type LogisticsNavItem,
} from '../../lib/logistics-nav'
import type { LogisticsNavBadges } from '../../queries/nav-badges'

/**
 * Los tres grupos con sus ítems (los que las claves de quien mira dejan ver). Lo comparten el `<aside>` de escritorio
 * y el cajón de móvil, así que el estado activo y el marcado del badge tienen
 * un solo lugar.
 *
 * El badge se dibuja distinto en cada grupo, y es del prototipo, no un
 * descuido: píldora con fondo en «Trabajo», texto plano coloreado en «Se
 * agrupan en», y cifra tenue en «Respaldo». Un ítem sin número no renderiza
 * nada — ni un `0`, ni un hueco.
 */
function NavBadge({
  value,
  variant,
  urgent,
}: {
  value: number
  variant: 'pill' | 'text' | 'faint'
  urgent: boolean
}) {
  if (variant === 'pill') {
    return (
      <span
        className={`tabular ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
          urgent
            ? 'bg-(--color-rust-soft) text-(--color-rust-ink)'
            : 'bg-(--color-surface-3) text-(--color-ink-soft)'
        }`}
      >
        {value}
      </span>
    )
  }
  if (variant === 'text') {
    return (
      <span
        className={`ml-auto shrink-0 text-[11px] font-medium ${
          urgent ? 'text-(--color-rust-ink)' : 'text-(--color-ink-soft)'
        }`}
      >
        {urgent ? `${value} vencida${value === 1 ? '' : 's'}` : value}
      </span>
    )
  }
  return (
    <span className="tabular ml-auto shrink-0 text-[11px] text-(--color-ink-faint)">
      {value}
    </span>
  )
}

function NavItem({
  item,
  badges,
  variant,
  onNavigate,
}: {
  item: LogisticsNavItem
  badges: LogisticsNavBadges
  variant: 'pill' | 'text' | 'faint'
  onNavigate?: (() => void) | undefined
}) {
  const pathname = usePathname()
  const active = isLogisticsNavActive(item.href, pathname)
  const value = item.badge ? badges[item.badge] : null
  // `null` = la cifra no existe todavía (la construyen G6 / G9). Se omite el
  // badge entero; un `0` diría «no hay nada que hacer», que es distinto.
  const urgent = item.urgent === true && value != null && value > 0
  // Un ítem `urgent` cuenta cosas vencidas: sin ninguna, no lleva número (un
  // `0` en «Declaraciones» sería ruido). Los demás sí muestran su `0`.
  const showBadge = value != null && !(item.urgent === true && value === 0)

  return (
    <li>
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
        {showBadge ? (
          <NavBadge value={value} variant={variant} urgent={urgent} />
        ) : null}
      </Link>
    </li>
  )
}

const BADGE_VARIANT = ['pill', 'text', 'faint'] as const

export function LogisticsNavList({
  badges,
  permissions,
  onNavigate,
}: {
  badges: LogisticsNavBadges
  /** Claves efectivas de quien mira: deciden qué ítems se ven. */
  permissions: readonly string[]
  /** Cerrar el cajón al navegar. Solo lo pasa el móvil. */
  onNavigate?: (() => void) | undefined
}) {
  return (
    <>
      {visibleLogisticsNav(permissions).map((group, i) => (
        <div key={group.label} className="mb-5 last:mb-0">
          <p className="mb-2 px-2 text-[10px] font-semibold tracking-[0.11em] text-(--color-ink-faint) uppercase">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <NavItem
                key={item.href}
                item={item}
                badges={badges}
                variant={BADGE_VARIANT[i] ?? 'faint'}
                onNavigate={onNavigate}
              />
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}
