'use client'

import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { Car, Ship, Building2, Handshake } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CatalogOrigin } from '@/features/catalogo/types'

const TABS: { origin: CatalogOrigin; label: string; icon: typeof Ship }[] = [
  { origin: 'usa', label: 'USA', icon: Car },
  { origin: 'china', label: 'China', icon: Ship },
  { origin: 'oficina', label: 'Oficina', icon: Building2 },
  { origin: 'dealer', label: 'Dealer', icon: Handshake },
]

/**
 * Conmutador USA / China / Oficina / Dealer. Son enlaces reales (`?origen=`) y no
 * estado local: el nav lateral ya apunta a `/vehiculos?origen=usa|china|oficina|dealer`
 * (`src/lib/layout/nav.ts`), así que el origen tiene que vivir en la URL para
 * que ese enlace marque el tab correcto y para que el back del navegador
 * funcione. Cambiar de tab descarta los filtros del anterior, que no aplican al
 * otro catálogo.
 */
export function CatalogoTabs({ active }: { active: CatalogOrigin }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()

  return (
    <div
      role="tablist"
      className="flex gap-1 rounded-lg border border-(--color-line) bg-(--color-surface-2) p-1"
    >
      {TABS.map(({ origin, label, icon: Icon }) => {
        const isActive = origin === active
        const params = new URLSearchParams()
        params.set('origen', origin)
        // El buscador es el único filtro que tiene sentido en ambos catálogos.
        const q = searchParams.get('q')
        if (q) {
          params.set('q', q)
        }
        return (
          <Link
            key={origin}
            href={`${pathname}?${params.toString()}`}
            role="tab"
            aria-selected={isActive}
            className={cn(
              'flex w-full min-w-0 justify-center items-center gap-1 rounded-md px-1.5 py-1.5 text-sm font-medium transition-colors sm:gap-1.5 sm:px-3',
              isActive
                ? 'bg-(--color-surface) text-(--color-copper) shadow-sm'
                : 'text-(--color-ink-faint) hover:text-(--color-ink)',
            )}
          >
            <Icon size={15} /> {label}
          </Link>
        )
      })}
    </div>
  )
}
