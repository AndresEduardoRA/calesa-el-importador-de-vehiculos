'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { visibleNav, liveNav, isNavItemActive } from '@/lib/layout/nav'
import { CollapsedTooltip } from '@/components/layout/collapsed-tooltip'
import { NavAccordion } from '@/components/layout/nav-accordion'
import { navLinkClass } from '@/components/layout/nav-link-class'
import { PerspectiveSwitcher } from '@/components/layout/perspective-switcher'
import { perspectiveLabel } from '@/lib/layout/perspective-shared'
import { useNotificationsContext } from '@/features/notificaciones/components/notifications-provider'
import { useChatContext } from '@/features/chat/components/chat-provider'
import { useSidebarCollapsed } from '@/lib/layout/sidebar-collapsed'
import { cn, roleLabelOf } from '@/lib/utils'
import type { LayoutShellProps } from '@/components/layout/types'
import Image from 'next/image'
import { Plus } from 'lucide-react'

export function Sidebar({
  profile,
  perspective,
  allowed,
  displayRole,
  permissions,
  live,
}: LayoutShellProps) {
  const roleText = roleLabelOf(displayRole.key, displayRole.name)
  const pathname = usePathname()
  // Los hrefs del acordeón llevan query (`/vehiculos?origen=china`), que
  // `usePathname()` no incluye: hace falta la búsqueda para marcar el activo.
  const search = useSearchParams().toString()
  const sections = live ? liveNav() : visibleNav(perspective, permissions)
  const collapsed = useSidebarCollapsed()
  // Mismo estado que la campanita del topbar (ver NotificationsProvider), así
  // que marcar como leído en una se refleja en el otro sin recargar.
  const { unread } = useNotificationsContext()
  // Mismo mecanismo para chat: un solo canal en ChatProvider, seedeado por
  // `chat_unread_total()` y mantenido al día por realtime.
  const { unreadTotal: chatUnread } = useChatContext()

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-screen shrink-0 flex-col border-r border-(--color-line) bg-(--color-surface) transition-[width] duration-200 ease-in-out lg:flex',
        collapsed ? 'w-20' : 'w-60',
      )}
    >
      {!collapsed && (
        <div className="flex px-5 py-8">
          <Link href="/dashboard">
            <Image
              className="mx-auto block dark:hidden"
              src="/img/logo-text.png"
              alt="Logo"
              width={150}
              height={40}
            />
            <Image
              className="mx-auto hidden dark:block"
              src="/img/logo-text-dark.png"
              alt="Logo"
              width={150}
              height={38}
            />
          </Link>
        </div>
      )}

      {collapsed && (
        <div className="flex px-5 py-8">
          <Link href="/dashboard">
            <Image
              className="mx-auto block dark:hidden h-[40.422px] object-cover"
              src="/img/logo_ip.png"
              alt="Logo"
              width={150}
              height={40}
            />
            <Image
              className="mx-auto hidden dark:block h-[40.422px] object-cover"
              src="/img/logo_ip-dark.png"
              alt="Logo"
              width={150}
              height={40}
            />
          </Link>
        </div>
      )}

      <nav
        className={cn(
          'flex-1 overflow-x-hidden overflow-y-auto pb-8',
          collapsed ? 'px-3' : 'px-5',
        )}
      >
        {collapsed ? (
          <CollapsedTooltip
            label={`Perspectiva: ${perspectiveLabel(
              allowed.find((a) => a.key === perspective) ?? {
                key: perspective,
                name: displayRole.name,
              },
            )}`}
          >
            {(handlers) => (
              <PerspectiveSwitcher
                current={perspective}
                allowed={allowed}
                collapsed
                {...handlers}
              />
            )}
          </CollapsedTooltip>
        ) : (
          <PerspectiveSwitcher current={perspective} allowed={allowed} />
        )}

        {collapsed ? (
          <CollapsedTooltip label="Nueva cotización">
            {(handlers) => (
              <Link
                href="/cotizaciones/nuevo"
                className="btn btn-primary mb-6 w-full justify-center px-0"
                {...handlers}
              >
                <Plus size={16} />
              </Link>
            )}
          </CollapsedTooltip>
        ) : (
          <Link
            href="/cotizaciones/nuevo"
            className="btn btn-primary w-full mb-6"
          >
            <Plus size={16} /> Nueva cotización
          </Link>
        )}

        {sections.map((section, index) => (
          <div key={section.section} className="mb-4">
            {collapsed ? (
              index > 0 && (
                <div
                  className="mx-1 mb-4 border-t border-(--color-line)"
                  aria-hidden
                />
              )
            ) : (
              <p className="mb-4 text-xs uppercase flex leading-5 text-(--color-ink-faint)">
                {section.section}
              </p>
            )}
            <ul className="space-y-1.5">
              {section.items.map((item) => {
                if (item.children) {
                  return (
                    <li key={item.href}>
                      <NavAccordion
                        item={item}
                        subItems={item.children}
                        pathname={pathname}
                        search={search}
                        collapsed={collapsed}
                      />
                    </li>
                  )
                }

                const active = isNavItemActive(item.href, pathname, search)
                const badge =
                  item.href === '/notificaciones'
                    ? unread
                    : item.href === '/chat'
                      ? chatUnread
                      : 0
                const linkClassName = navLinkClass({ active, collapsed })
                return (
                  <li key={item.href}>
                    {collapsed ? (
                      <CollapsedTooltip
                        label={
                          badge > 0
                            ? `${item.label} (${badge} sin leer)`
                            : item.label
                        }
                      >
                        {(handlers) => (
                          <Link
                            href={item.href}
                            className={linkClassName}
                            {...handlers}
                          >
                            {/* Comprimido no cabe el contador: punto sobre el icono. */}
                            <span className="relative shrink-0">
                              <item.icon size={20} className="shrink-0" />
                              {badge > 0 && (
                                <span
                                  className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-(--color-copper)"
                                  aria-hidden
                                />
                              )}
                            </span>
                          </Link>
                        )}
                      </CollapsedTooltip>
                    ) : (
                      <Link href={item.href} className={linkClassName}>
                        <item.icon size={20} className="shrink-0" />
                        {item.label}
                        {badge > 0 && (
                          <span className="ml-auto flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-(--color-copper) px-1 text-[0.6rem] font-bold text-white">
                            {badge > 9 ? '9+' : badge}
                          </span>
                        )}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-(--color-line) p-3">
        {collapsed ? (
          <CollapsedTooltip label={`${profile.full_name} · ${roleText}`}>
            {(handlers) => (
              <div
                className="flex items-center justify-center rounded px-0 py-2"
                {...handlers}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-copper-soft text-xs font-bold text-(--color-copper-dark)">
                  {profile.full_name.slice(0, 1).toUpperCase()}
                </div>
              </div>
            )}
          </CollapsedTooltip>
        ) : (
          <div className="flex items-center gap-3 rounded px-2 py-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-copper-soft text-xs font-bold text-(--color-copper-dark)">
              {profile.full_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {profile.full_name}
              </p>
              <p className="text-xs text-(--color-ink-faint)">{roleText}</p>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
