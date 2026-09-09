import { cn } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import type { MonthlyProfitData } from '../queries/monthly-profit'

/** `$18,300` → `$18.3k`. Etiqueta de barra: no cabe el número completo. */
function compactUsd(value: number): string {
  if (value === 0) {
    return '—'
  }
  const sign = value < 0 ? '−' : ''
  const abs = Math.abs(value)
  if (abs < 1000) {
    return `${sign}$${Math.round(abs)}`
  }
  return `${sign}$${Math.round(abs / 100) / 10}k`
}

/**
 * Ganancia mes a mes, seis barras.
 *
 * **Un mes en cero se dibuja punteado y con "—", no con una barra de altura
 * cero**: cero ganancia y cero ventas cerradas son afirmaciones distintas, y
 * una barra aplastada contra el eje se lee como la primera. Es el mismo
 * criterio con el que `MARGIN_COLUMNS` escribe "Sin precio de venta" en vez de
 * `$0`.
 *
 * Las barras negativas (un mes que cerró perdiendo) se pintan en rojo y con su
 * altura relativa al mismo máximo: la escala es de valor absoluto, así que un
 * mes malo se ve tan alto como uno bueno del mismo tamaño.
 */
export function ProfitByMonthCard({
  data,
  selectedMonth,
}: {
  data: MonthlyProfitData
  selectedMonth: string
}) {
  const max = Math.max(1, ...data.series.map((m) => Math.abs(m.profitUsd)))
  const monthsWithSales = data.series.filter((m) => m.salesCount > 0).length

  return (
    <FinanceCard
      panelId="ganancia"
      title="Ganancia por mes"
      headerMeta={
        <span className="text-[0.7188rem] text-(--color-ink-faint)">
          {data.totalSales} {data.totalSales === 1 ? 'venta' : 'ventas'} en{' '}
          {data.series.length} meses
        </span>
      }
      info={{
        label: 'Ganancia por mes',
        subtitle: 'Ganancia y desviación no son lo mismo',
        paragraphs: [
          'La barra muestra la ganancia de los vehículos con venta registrada en ese mes: precio de venta menos costo real. Un mes en cero se dibuja punteado a propósito — no es que no ganamos nada, es que todavía no se cerró ninguna venta.',
          'Los montos salen del mismo cálculo que la ficha del vehículo (get_vehicle_margin), no de una fórmula propia de esta pantalla: la barra de un mes y la tabla de cerrados de ese mes son el mismo dato.',
        ],
        bullets: [
          {
            k: 'Ganancia',
            v: 'Precio de venta − costo real. Es lo que quedó.',
          },
          {
            k: 'Desviación',
            v: 'Cotizado − costo real. Mide si la cotización se quedó corta, no lo que ganamos.',
          },
          {
            k: 'Costo real',
            v: 'Todos los gastos vivos del vehículo, externos e internos. Los borrados no cuentan.',
          },
          {
            k: 'Sin precio',
            v: 'Una venta sin precio cargado no suma al total en vez de contar como cero.',
          },
          {
            k: 'Corte de mes',
            v: 'Calendario Bolivia, no UTC. Una venta del 31 a las 22:00 cuenta en ese mes.',
          },
        ],
      }}
      footer="Ganancia = precio de venta − costo real. Un mes en cero significa sin ventas cerradas, no sin resultado."
    >
      <div className="flex flex-1 flex-col justify-center">
        <div className="mt-4 grid h-[7.5rem] grid-cols-6 items-end gap-3">
          {data.series.map((month) => {
            const empty = month.salesCount === 0
            const height = empty
              ? '10px'
              : `${Math.max((Math.abs(month.profitUsd) / max) * 96, 4)}px`
            const selected = month.month === selectedMonth
            return (
              <div
                key={month.month}
                className="flex h-full min-w-0 flex-col items-center justify-end gap-1.5"
              >
                <span
                  className={cn(
                    'tabular text-[0.6875rem] font-medium',
                    selected
                      ? 'text-(--color-ink)'
                      : 'text-(--color-ink-faint)',
                  )}
                >
                  {compactUsd(month.profitUsd)}
                </span>
                <span
                  style={{ height }}
                  className={cn(
                    'block w-full rounded-t',
                    empty
                      ? 'border border-dashed border-(--color-line-strong)'
                      : month.profitUsd < 0
                        ? 'bg-(--color-rust)'
                        : 'bg-(--color-pine)',
                    !empty && !selected && 'opacity-70',
                  )}
                />
              </div>
            )
          })}
        </div>

        <div className="mt-2 grid grid-cols-6 gap-3">
          {data.series.map((month) => (
            <span
              key={month.month}
              className={cn(
                'min-w-0 text-center text-[0.6875rem]',
                month.month === selectedMonth
                  ? 'text-(--color-ink)'
                  : 'text-(--color-ink-faint)',
              )}
            >
              {month.shortLabel}
            </span>
          ))}
        </div>

        {monthsWithSales === 0 && (
          <p className="mt-4 text-xs text-(--color-ink-faint)">
            Ninguno de los últimos {data.series.length} meses registra ventas
            cerradas. Eso es «sin cierres», no «sin resultado».
          </p>
        )}
      </div>
    </FinanceCard>
  )
}
