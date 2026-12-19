'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  Menu,
  LogOut,
  Plus,
  RotateCw,
  PanelLeftClose,
  PanelLeftOpen,
  HelpCircle,
  Moon,
  Sun,
} from 'lucide-react'
import { NotificationsBell } from '@/features/notificaciones/components/notifications-bell'
import { GlobalSearchLauncher } from '@/features/buscador/components'
import { useClickOutside } from '@/hooks/use-click-outside'
import { visibleNav, liveNav, isNavItemActive } from '@/lib/layout/nav'
import { HistoryButtons } from '@/components/layout/history-buttons'
import { NavAccordion } from '@/components/layout/nav-accordion'
import { navLinkClass } from '@/components/layout/nav-link-class'
import { PerspectiveSwitcher } from '@/components/layout/perspective-switcher'
import {
  useSidebarCollapsed,
  toggleSidebarCollapsed,
} from '@/lib/layout/sidebar-collapsed'
import { LiveToggle } from '@/features/live/components/live-toggle'
import { HelpDrawer } from '@/components/layout/help-drawer'
import { ExchangeRateWidget } from '@/components/layout/exchange-rate-widget'
import { useTheme } from '@/components/layout/theme-provider'
import { roleLabelOf } from '@/lib/utils'
import type { HelpLink } from '@/types/database'
import type { LayoutShellProps } from '@/components/layout/types'
import type { ExchangeRates } from '@/features/configuracion/queries/exchange-rates'
import Image from 'next/image'

/** Fila de acción del menú de perfil: ícono + label + estado a la derecha. */
const menuRow =
  'flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-sm transition-colors hover:bg-(--color-surface-2)'

export function TopbarApp({
  profile,
  perspective,
  allowed,
  simulating,
  displayRole,
  permissions,
  live,
  helpLinks,
  hiddenLinkIds,
  exchangeRates,
}: LayoutShellProps & {
  helpLinks: HelpLink[]
  hiddenLinkIds: string[]
  exchangeRates: ExchangeRates | null
}) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [signoutOpen, setSignoutOpen] = useState(false)
  // El drawer de ayuda se dispara desde el menú de perfil, pero su estado vive
  // acá: el menú se desmonta al cerrarse y se llevaría el drawer con él.
  const [helpOpen, setHelpOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const pathname = usePathname()
  // Ver `sidebar.tsx`: los hijos del acordeón se distinguen por la query.
  const search = useSearchParams().toString()
  const sections = live ? liveNav() : visibleNav(perspective, permissions)
  const roleText = roleLabelOf(displayRole.key, displayRole.name)
  const sidebarCollapsed = useSidebarCollapsed()
  const { dark, toggle: toggleTheme } = useTheme()

  // Quién puede *editar* el tipo de cambio desde el topbar. Gating de UI: el
  // candado real está en `updateDollarRates` y en el RPC. Se mira la
  // perspectiva activa (no el rol real) para que simular "asesor" muestre lo
  // que ve un asesor, que es de lo que sirve la simulación.
  const canEditRates = perspective === 'admin' || perspective === 'owner'

  // Cierra el menú móvil al navegar, ajustando el estado durante el render
  // (evita el set-state dentro de un efecto para un cambio derivado de props).
  const [prevPathname, setPrevPathname] = useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setMobileOpen(false)
  }

  useClickOutside(menuRef, () => setMenuOpen(false))

  return (
    <>
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-2 border-b sm:gap-3 border-(--color-line) bg-(--color-surface) px-3 backdrop-blur sm:px-6">
        <div className="flex min-w-0 items-center sm:gap-3">
          <button
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-foreground lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Menú"
          >
            <Menu size={18} />
          </button>

          <HistoryButtons />

          {/* En la PWA no hay botón de recargar del navegador. Los filtros, la
              pestaña y el drawer viven en la URL: recargar vuelve a la misma pantalla. */}
          <button
            type="button"
            onClick={() => window.location.reload()}
            aria-label="Recargar página"
            title="Recargar página"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-foreground lg:h-9 lg:w-9"
          >
            <RotateCw size={18} />
          </button>

          <button
            type="button"
            onClick={toggleSidebarCollapsed}
            aria-pressed={sidebarCollapsed}
            aria-label={
              sidebarCollapsed
                ? 'Expandir menú lateral'
                : 'Comprimir menú lateral'
            }
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-foreground lg:flex"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
          </button>

          {/* El saludo y el tipo de cambio vivían en el `PageHeader` de
              `/dashboard`. Acá son globales al grupo de rutas: el tipo de cambio
              se consulta desde cualquier pantalla, no solo desde el inicio. */}
          <p className="hidden truncate text-sm font-medium md:block">
            Hola, {profile.full_name.split(' ').slice(0, 2).join(' ')} 👋
          </p>

          <ExchangeRateWidget rates={exchangeRates} canEdit={canEditRates} />
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <GlobalSearchLauncher
            perspective={perspective}
            allowed={allowed}
            simulating={simulating}
          />

          <NotificationsBell />

          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-2 h-11 rounded-full border border-(--color-line-strong) bg-(--color-surface) py-1 pl-2 pr-2 sm:pr-3.5"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-copper-soft text-xs font-bold text-(--color-copper-dark)">
                {profile.full_name.slice(0, 1).toUpperCase()}
              </span>
              <span className="hidden text-sm font-medium sm:block">
                {profile.full_name.split(' ')[0]}
              </span>
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded border border-(--color-line-strong) bg-(--color-surface) shadow-xl">
                <div className="border-b border-(--color-line) px-4 py-3">
                  <p className="truncate text-sm font-medium">
                    {profile.full_name}
                  </p>
                  <p className="truncate text-xs text-(--color-ink-faint)">
                    {profile.email}
                  </p>
                  <p className="mt-1 text-xs font-medium text-(--color-copper)">
                    {roleText}
                  </p>
                </div>

                {/* Controles antes sueltos en el topbar. El tema deja el menú
                    abierto para que el cambio se vea; live y ayuda lo cierran. */}
                <div className="border-b border-(--color-line)">
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className={menuRow}
                  >
                    {dark ? (
                      <Sun size={15} className="shrink-0" />
                    ) : (
                      <Moon size={15} className="shrink-0" />
                    )}
                    <span className="flex-1">Tema</span>
                    <span className="shrink-0 text-xs text-(--color-ink-faint)">
                      {dark ? 'Oscuro' : 'Claro'}
                    </span>
                  </button>

                  <LiveToggle onToggled={() => setMenuOpen(false)} />

                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      setHelpOpen(true)
                    }}
                    className={menuRow}
                  >
                    <HelpCircle size={15} className="shrink-0" />
                    <span className="flex-1">Ayuda</span>
                  </button>
                </div>

                <Link
                  href="/perfil"
                  onClick={() => setMenuOpen(false)}
                  className="block px-4 py-2.5 text-sm hover:bg-(--color-surface-2)"
                >
                  Mi perfil
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    setSignoutOpen(true)
                  }}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm text-(--color-rust) hover:bg-(--color-rust-soft)"
                >
                  <LogOut size={15} /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Fuera del menú a propósito: debe seguir montado cuando el menú cierra.
          Ayuda está disponible en todas las perspectivas y modos (live o no). */}
      <HelpDrawer
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        links={helpLinks}
        hiddenIds={hiddenLinkIds}
      />

      {/* Signout confirmation modal */}
      {signoutOpen && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={(e) => e.target === e.currentTarget && setSignoutOpen(false)}
        >
          <div className="mx-4 w-full max-w-sm rounded-xl border border-(--color-line) bg-(--color-surface) p-6 shadow-2xl">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-(--color-rust-soft)">
              <LogOut size={20} className="text-(--color-rust)" />
            </div>
            <h2 className="text-base font-semibold">¿Cerrar sesión?</h2>
            <p className="mt-1.5 text-sm text-(--color-ink-soft)">
              Serás desconectado de tu cuenta.
            </p>
            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={() => setSignoutOpen(false)}
                className="flex-1 rounded-lg border border-(--color-line) px-4 py-2 text-sm font-medium transition-colors hover:bg-(--color-surface-2)"
              >
                Cancelar
              </button>
              <form action="/auth/signout" method="post" className="flex-1">
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-(--color-rust) px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90"
                >
                  <LogOut size={14} />
                  Cerrar sesión
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
          />

          <div className="absolute left-0 top-0 flex h-full w-72 flex-col overflow-hidden border-r border-(--color-line) bg-(--color-surface)">
            <div className="flex px-5 py-8">
              <Link href="/dashboard" onClick={() => setMobileOpen(false)}>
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

            <nav className="flex-1 overflow-y-auto px-5 pb-8">
              <PerspectiveSwitcher current={perspective} allowed={allowed} />

              <Link
                href="/cotizaciones/nuevo"
                className="btn btn-primary w-full mb-6"
              >
                <Plus size={16} /> Nueva cotización
              </Link>

              {sections.map((section) => (
                <div key={section.section} className="mb-4">
                  <p className="mb-4 flex text-xs leading-5 uppercase text-(--color-ink-faint)">
                    {section.section}
                  </p>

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
                              onNavigate={() => setMobileOpen(false)}
                            />
                          </li>
                        )
                      }

                      const active = isNavItemActive(
                        item.href,
                        pathname,
                        search,
                      )

                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className={navLinkClass({ active })}
                          >
                            <item.icon size={20} className="shrink-0" />
                            {item.label}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))}
            </nav>

            <div className="border-t border-(--color-line) p-3">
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
            </div>
          </div>
        </div>
      )}
    </>
  )
}
