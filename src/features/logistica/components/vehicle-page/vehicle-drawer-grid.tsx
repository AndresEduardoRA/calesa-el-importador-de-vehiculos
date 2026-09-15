'use client'

import { useEffect, useState } from 'react'
import {
  ChevronRight,
  FileCheck2,
  History,
  Ship,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { Drawer } from '@/components/ui/drawer'
import type { DrawerKey, DrawerTileSummary } from '../../lib/vehicle-drawers'

const TILE_META: Record<DrawerKey, { label: string; icon: LucideIcon }> = {
  documentos: { label: 'Documentos', icon: FileCheck2 },
  plata: { label: 'Plata', icon: Wallet },
  'viaja-con': { label: 'Viaja con', icon: Ship },
  bitacora: { label: 'Bitácora', icon: History },
}

const ORDER: DrawerKey[] = ['documentos', 'plata', 'viaja-con', 'bitacora']

/**
 * Los anclas viejas de esta pantalla (`#gastos-panel`, hoy en
 * `vehicle-quick-links.tsx`; `#relaciones`, hoy en `belongs-to-card.tsx`)
 * apuntaban a un nodo que existía siempre en la página. Ahora ese nodo solo
 * existe con su cajón abierto, así que el hash **abre el cajón** en vez de
 * hacer scroll a un lugar que puede no estar montado — el mapeo son los
 * mismos dos strings de siempre, para no tener que tocar esos dos archivos.
 */
const HASH_TO_KEY: Record<string, DrawerKey> = {
  'gastos-panel': 'plata',
  relaciones: 'viaja-con',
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
 * Solo escritorio (`side="right"`): la hoja inferior de teléfono es un commit
 * aparte (`FilterShell` ya sienta el criterio bottom-sheet para esa forma).
 */
export function VehicleDrawerGrid({
  summaries,
  bodies,
}: {
  summaries: Record<DrawerKey, DrawerTileSummary>
  bodies: Record<DrawerKey, React.ReactNode>
}) {
  const [openKey, setOpenKey] = useState<DrawerKey | null>(null)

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
      <div className="grid grid-cols-4 gap-3">
        {ORDER.map((key) => {
          const { label, icon: Icon } = TILE_META[key]
          const summary = summaries[key]
          return (
            <button
              key={key}
              type="button"
              onClick={() => setOpenKey(key)}
              className="flex flex-col gap-2 rounded-xl border border-(--color-line) bg-(--color-surface) px-4 py-3 text-left hover:border-(--color-line-strong) hover:bg-(--color-surface-2)"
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
              {summary.hint && (
                <span className="truncate text-[11.5px] leading-relaxed text-(--color-ink-faint)">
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
          size="xl"
        >
          {bodies[key]}
        </Drawer>
      ))}
    </>
  )
}
