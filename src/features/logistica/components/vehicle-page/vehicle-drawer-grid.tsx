'use client'

import { useEffect, useState } from 'react'
import {
  ChevronRight,
  FileCheck2,
  History,
  UsersRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import { useMediaQuery } from '@/hooks/use-media-query'
import type { DrawerKey, DrawerTileSummary } from '../../lib/vehicle-drawers'
import { DrawerOpenProvider } from './drawer-open-context'

const TILE_META: Record<DrawerKey, { label: string; icon: LucideIcon }> = {
  documentos: { label: 'Documentos', icon: FileCheck2 },
  plata: { label: 'Plata', icon: Wallet },
  relaciones: { label: 'Relaciones', icon: UsersRound },
  bitacora: { label: 'Bitácora', icon: History },
}

const ORDER: DrawerKey[] = ['documentos', 'plata', 'relaciones', 'bitacora']

/**
 * Los anclas viejas de esta pantalla (`#gastos-panel`, hoy en
 * `vehicle-quick-links.tsx`; `#relaciones`, la relación comercial)
 * apuntaban a un nodo que existía siempre en la página. Ahora ese nodo solo
 * existe con su cajón abierto, así que el hash **abre el cajón** en vez de
 * hacer scroll a un lugar que puede no estar montado — el mapeo son los
 * mismos dos strings de siempre, para no tener que tocar esos dos archivos.
 */
const HASH_TO_KEY: Record<string, DrawerKey> = {
  'gastos-panel': 'plata',
  relaciones: 'relaciones',
}

/**
 * Los cuatro cajones de `1a` (zona 4): una fila de carátulas que responden
 * sin abrir, y el `Drawer` real detrás de cada una con el panel que ya
 * existe, montado tal cual — este componente no sabe qué hay adentro, solo
 * dónde ponerlo (`bodies`, un `ReactNode` por cajón, ensamblado por
 * `VehicleLogisticsDetail`).
 *
 * **Por qué es 'use client' y el resto de la pantalla no.** Es el único
 * pedazo de esta página que necesita estado (qué cajón está abierto) y
 * `window.location.hash` — nada de lo que compone (`DocumentChecklistPanel`,
 * `ExpensesPanel`, etc.) deja de poder ser lo que ya era; simplemente entran
 * como children de un padre cliente, patrón estándar de Server Components.
 *
 * **El foco en el encabezado (§4 del encargo) ya lo hace `Drawer`**: al
 * abrir, enfoca su propio panel (`role="dialog" aria-labelledby={titleId}`),
 * así que no hace falta lógica de foco acá — solo abrir el cajón correcto.
 *
 * **Dos formas, una por ancho** (traducción 2 de `2a`). En `≥lg` las cuatro
 * carátulas van en una fila y el cajón entra desde la derecha; por debajo van
 * en 2×2 y el cajón es **hoja por abajo** — un panel lateral de 452 px sobre
 * 390 px de ancho es una pantalla entera sin contexto. Es el mismo criterio
 * que `FilterShell` ya aplica a los filtros (`filter-shell.tsx:295`), con su
 * `max-h-[85dvh]`, su cierre por fondo y su cabecera con `×`; acá se le suma
 * la agarradera (`handle`, opt-in en `Drawer`), que `FilterShell` no pide.
 *
 * El lado se elige con `useMediaQuery` y no con clases: `Drawer` monta por
 * portal sobre `document.body` con `position: fixed`, así que un `lg:hidden`
 * en el árbol de React no alcanzaría para tener dos variantes — el `side` es
 * una prop, no una clase. `serverValue = false` (teléfono) para que el primer
 * pintado del servidor sea el más angosto y la hidratación no salte.
 */
export function VehicleDrawerGrid({
  summaries,
  bodies,
}: {
  summaries: Record<DrawerKey, DrawerTileSummary>
  bodies: Record<DrawerKey, React.ReactNode>
}) {
  const [openKey, setOpenKey] = useState<DrawerKey | null>(null)
  const isDesktop = useMediaQuery('(min-width: 64rem)')

  useEffect(() => {
    function syncFromHash() {
      const key = HASH_TO_KEY[window.location.hash.slice(1)]
      if (key) {
        setOpenKey(key)
      }
    }
    syncFromHash()
    window.addEventListener('hashchange', syncFromHash)
    return () => window.removeEventListener('hashchange', syncFromHash)
  }, [])

  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4 lg:gap-3">
        {ORDER.map((key) => {
          const { label, icon: Icon } = TILE_META[key]
          const summary = summaries[key]
          return (
            <button
              key={key}
              type="button"
              onClick={() => setOpenKey(key)}
              className="flex min-h-11 flex-col gap-1.5 rounded-xl border border-(--color-line) bg-(--color-surface) px-3.5 py-3 text-left hover:border-(--color-line-strong) hover:bg-(--color-surface-2) lg:gap-2 lg:px-4"
            >
              <span className="flex items-center gap-2">
                <Icon size={16} className="text-(--color-copper-ink)" />
                <span className="text-[12.5px] font-semibold text-(--color-ink)">
                  {label}
                </span>
                <ChevronRight
                  size={15}
                  className="ml-auto shrink-0 text-(--color-ink-faint)"
                  aria-hidden
                />
              </span>
              <span className="tabular text-[19px] leading-none font-semibold tracking-[-0.01em] text-(--color-ink)">
                {summary.value}
              </span>
              {/* En teléfono la carátula tiene poco ancho útil: el hint
                  envuelve en vez de recortarse. `lg:truncate` conserva una
                  sola línea en escritorio. */}
              {summary.hint && (
                <span className="text-[11.5px] leading-relaxed text-(--color-ink-faint) lg:truncate">
                  {summary.hint}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {ORDER.map((key) => (
        <Drawer
          key={key}
          open={openKey === key}
          onClose={() => setOpenKey(null)}
          title={TILE_META[key].label}
          side={isDesktop ? 'right' : 'bottom'}
          size="xl"
          handle={!isDesktop}
        >
          <DrawerOpenProvider value={openKey === key}>
            {bodies[key]}
          </DrawerOpenProvider>
        </Drawer>
      ))}
    </>
  )
}
