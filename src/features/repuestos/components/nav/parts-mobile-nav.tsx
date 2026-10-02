'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, Menu } from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { PartsNavList } from './parts-nav-list'

/**
 * La misma nav, en móvil: por debajo de `lg` la sidebar no se muestra, y sin
 * este cajón la sección quedaría sin ninguna navegación. `(repuestos)` no
 * monta `TopbarApp`, así que no hereda el suyo.
 *
 * El cajón se cierra al navegar —sin eso queda tapando la pantalla a la que
 * acaba de llevar— y trae el enlace de vuelta al panel, que en escritorio vive
 * en la cabecera de la sidebar.
 */
export function PartsMobileNav({
  permissions,
}: {
  permissions: readonly string[]
}) {
  const [open, setOpen] = useState(false)

  return (
    <div className="lg:hidden">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir la navegación de repuestos"
        className="flex h-9 w-9 items-center justify-center rounded-lg text-(--color-ink-soft) transition-colors hover:bg-(--color-surface-2) hover:text-(--color-ink)"
      >
        <Menu size={18} />
      </button>

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Repuestos"
        side="left"
        size="sm"
      >
        <Link
          href="/dashboard"
          onClick={() => setOpen(false)}
          className="mb-4 flex items-center gap-1.5 text-[12.5px] text-(--color-ink-soft) transition-colors hover:text-(--color-ink)"
        >
          <ArrowLeft size={15} className="shrink-0" />
          Panel
        </Link>
        <PartsNavList
          permissions={permissions}
          onNavigate={() => setOpen(false)}
        />
      </Drawer>
    </div>
  )
}
