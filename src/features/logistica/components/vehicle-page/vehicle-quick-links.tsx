import Link from 'next/link'
import { Car, FolderOpen, Receipt, Workflow } from 'lucide-react'
import { fmtUsd } from '@/lib/utils'
import type { VehicleState } from '@/types/database'

/**
 * Los 4 atajos de `docs/rediseno/logistica.dc.html` ("Vehículo · ficha").
 *
 * **No son los del prototipo** (Documentos/Gastos con conteos de ejemplo):
 * esta página ya muestra el checklist de documentos y el panel de gastos
 * COMPLETOS, en la misma pantalla (`DocumentChecklistPanel`,
 * `ExpensesPanel`) — el prototipo, que no los dibuja, sí necesita un atajo a
 * un panel que no existía ahí. Elegidos por lo que la ficha real *no* muestra
 * ya en otro lado:
 *
 * - **Ficha comercial** (`/vehiculos/usa/{id}`) — la vista de venta de este
 *   mismo vehículo. `BelongsToCard` linkea a la sección Relaciones (cliente y
 *   cotización), que es otra cosa; esto es la ficha entera.
 * - **Archivos** (`/logistica/archivos/vehiculo/{id}`) — el explorador de
 *   archivos por vehículo (G9), que trae también los documentos de otras
 *   fases y el historial de subida; el checklist de esta página solo muestra
 *   lo esperado hasta la fase actual.
 * - **Gastos** — ancla a `ExpensesPanel`, más abajo en la misma página.
 * - **La cadena** — vuelve al agrupado por fase, filtrado en la fase actual
 *   de este vehículo (mismo `?fase=` que ya resuelve `/logistica/cadena`).
 */
export function VehicleQuickLinks({
  vehicleId,
  currentState,
  documentsCount,
  expensesTotalUsd,
}: {
  vehicleId: string
  currentState: VehicleState | null
  documentsCount: number
  expensesTotalUsd: number
}) {
  const links = [
    {
      href: `/vehiculos/usa/${vehicleId}`,
      icon: Car,
      label: 'Ficha comercial',
      hint: 'Ver venta',
    },
    {
      href: `/logistica/archivos/vehiculo/${vehicleId}`,
      icon: FolderOpen,
      label: 'Archivos',
      hint: `${documentsCount} ${documentsCount === 1 ? 'archivo' : 'archivos'}`,
    },
    {
      href: '#gastos-panel',
      icon: Receipt,
      label: 'Gastos',
      hint: fmtUsd(expensesTotalUsd),
    },
    {
      href: currentState
        ? `/logistica/cadena?fase=${currentState.id}`
        : '/logistica/cadena',
      icon: Workflow,
      label: 'La cadena',
      hint: currentState?.name ?? 'Ver fases',
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {links.map((l) => (
        <Link
          key={l.label}
          href={l.href}
          className="min-w-0 rounded-xl border border-(--color-line) bg-(--color-surface) px-3.5 py-3 hover:border-(--color-line-strong)"
        >
          <l.icon size={16} className="text-(--color-copper-ink)" />
          <p className="mt-2 text-[12.5px] font-medium text-(--color-ink)">
            {l.label}
          </p>
          <p className="tabular mt-0.5 truncate text-[11.5px] text-(--color-ink-faint)">
            {l.hint}
          </p>
        </Link>
      ))}
    </div>
  )
}
