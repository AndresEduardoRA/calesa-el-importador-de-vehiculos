import Link from 'next/link'
import { ArrowUpRight, Truck } from 'lucide-react'
import { EmptyState, StatePill } from '@/components/ui/ui'
import { signalLabel, vehicleHref } from '../lib/admin-alert-display'
import type { AdminAlertRow } from '../queries/admin-operations'

const SHOWN = 5

/**
 * "Lo más urgente": las primeras `SHOWN` filas de `queue.alerts`, que ya
 * vienen ordenadas por severidad y antigüedad desde `getAdminOperations()` —
 * acá no se reordena nada, solo se recorta y se compacta en una línea por
 * fila. El detalle completo es el mismo que la tabla de alertas, así que el
 * "Ver detalle" de esta tarjeta abre el drawer `alertas` en vez de uno propio.
 */
export function UrgentListCard({
  rows,
  headerAction,
}: {
  rows: AdminAlertRow[]
  headerAction?: React.ReactNode
}) {
  const shown = rows.slice(0, SHOWN)
  const rest = rows.length - shown.length

  return (
    <section className="min-w-0 flex-[1_1_100%] rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <div className="flex flex-wrap items-center justify-between gap-2 p-5 pb-3.5">
        <h2 className="flex items-center gap-2 font-semibold">
          <Truck size={16} className="text-(--color-copper)" /> Lo más urgente
        </h2>
        <div className="ml-auto flex shrink-0 items-center gap-2.5">
          <span className="text-xs text-(--color-ink-faint)">
            ordenado por severidad
          </span>
          {headerAction}
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="px-5 pb-5">
          <EmptyState
            icon={<Truck size={32} />}
            title="Sin alertas de operación"
            description="Ningún vehículo trabado, con ETA cerca ni tributos por vencer."
          />
        </div>
      ) : (
        <>
          <ul>
            {shown.map((row) => (
              <li
                key={row.vehicleId}
                className="flex flex-col gap-2 border-t border-(--color-line) px-5 py-3 sm:grid sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto] sm:items-center sm:gap-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        row.stateColor ?? 'var(--color-line-strong)',
                    }}
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{row.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5">
                      <span className="badge">Lote {row.lot}</span>
                      <StatePill name={row.stateName} color={row.stateColor} />
                    </p>
                  </div>
                </div>
                <p className="min-w-0 truncate text-sm text-(--color-ink-soft)">
                  {signalLabel(row.signals[0]!)}
                </p>
                <Link
                  href={vehicleHref(row.vehicleId)}
                  className="btn btn-sm btn-ghost self-start gap-1 sm:shrink-0 sm:self-auto"
                >
                  Abrir <ArrowUpRight size={13} />
                </Link>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-line) bg-(--color-paper-soft) px-5 py-3">
            <span className="text-xs text-(--color-ink-faint)">
              {rest > 0
                ? `Quedan ${rest} ${rest === 1 ? 'vehículo' : 'vehículos'} con alguna señal abierta.`
                : 'Mostrando todos los vehículos con alguna señal abierta.'}
            </span>
            <Link
              href="/logistica"
              className="inline-flex items-center gap-1.5 text-xs text-(--color-copper-ink)"
            >
              Ver el tablero completo <ArrowUpRight size={13} />
            </Link>
          </div>
        </>
      )}
    </section>
  )
}
