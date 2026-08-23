import Link from 'next/link'
import { CalendarClock, Ship, FileStack } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { fmtDate } from '@/lib/dates'
import { PanelCard } from './panel-card'
import type { DeadlineRow } from '../../queries/logistics-metrics'

const KIND = {
  eta: { label: 'ETA de embarque', icon: Ship },
  tax_due: { label: 'Vencimiento de tributos', icon: FileStack },
} as const

/**
 * Vencimientos próximos (§2.2.2, métrica #6). **Tabla y no gráfico**: son más
 * de siete clases con significado, y sobre todo es la única tarjeta accionable
 * del panel — cada fila abre el drawer que ya existe para esa entidad.
 *
 * El estado de cada fila lo lleva el texto ("vence hoy", "hace 3 días"), no el
 * color: el badge es refuerzo. Quien no distinga colores lee lo mismo.
 */
export function DeadlinesCard({ rows }: { rows: DeadlineRow[] }) {
  return (
    <PanelCard
      title="Vencimientos próximos"
      hint="Ventanas de aviso de configuración. Cada fila abre su embarque o su declaración."
    >
      {rows.length === 0 ? (
        <EmptyState
          icon={<CalendarClock size={28} />}
          title="Sin vencimientos en la ventana"
          description="Ningún embarque con ETA ni declaración con tributos por vencer en los próximos días."
        />
      ) : (
        <ul className="divide-y divide-(--color-line)">
          {rows.map((row) => {
            const meta = KIND[row.kind]
            const Icon = meta.icon
            const overdue = row.daysLeft < 0
            const when =
              row.daysLeft === 0
                ? 'vence hoy'
                : overdue
                  ? `vencido hace ${Math.abs(row.daysLeft)} d`
                  : `en ${row.daysLeft} d`

            return (
              <li key={`${row.kind}:${row.id}`}>
                <Link
                  href={row.href}
                  className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-(--color-surface-3)"
                >
                  <span
                    aria-hidden
                    className="shrink-0 text-(--color-ink-faint)"
                  >
                    <Icon size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {row.label}
                    </span>
                    <span className="block text-xs text-(--color-ink-faint)">
                      {meta.label} · {fmtDate(row.date)}
                    </span>
                  </span>
                  <span
                    className={`badge shrink-0 ${overdue ? 'badge-rust' : 'badge-copper'}`}
                  >
                    {when}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </PanelCard>
  )
}
