'use client'

import { useState } from 'react'
import { Menu } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { LogisticsNavList } from './logistics-nav-list'
import type { LogisticsNavBadges } from '../../queries/nav-badges'

/**
 * La misma nav, en móvil.
 *
 * Existe porque `LogisticaSubNav` scrolleaba horizontal y con eso la sección
 * era navegable en un teléfono; una sidebar `lg:flex` a secas habría **quitado**
 * la navegación por debajo de ese breakpoint, que es peor que lo que había.
 * `(logistica)` no monta `TopbarApp`, así que no hereda su cajón: este es el
 * suyo, con el mismo patrón.
 *
 * El cajón se cierra al navegar — sin eso queda tapando la pantalla a la que
 * acaba de llevar.
 */
export function LogisticsMobileNav({
  badges,
  permissions,
}: {
  badges: LogisticsNavBadges
  permissions: readonly string[]
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir la navegación de logística"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-(--color-ink)"
      >
        <Menu size={18} />
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Logística"
        side="left"
        size="sm"
      >
        <LogisticsNavList
          badges={badges}
          permissions={permissions}
          onNavigate={() => setOpen(false)}
        />
      </Drawer>
    </div>
  )
}
