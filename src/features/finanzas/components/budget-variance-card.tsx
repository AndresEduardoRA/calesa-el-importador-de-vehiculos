import { cn, fmtUsd } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import {
  VARIANCE_CARD_ROWS,
  type BudgetVarianceData,
} from '../queries/budget-variance'

/** `+$1,240` / `−$860`: el signo es el dato, así que va explícito. */
export function signedUsd(value: number): string {
  return `${value >= 0 ? '+' : '−'}${fmtUsd(Math.abs(value))}`
}

/**
 * Desviación presupuestaria de los vehículos en curso: barras divergentes a los
 * lados de un eje central. A la izquierda (rojo) los que ya se pasaron de lo
 * cotizado, a la derecha (verde) los que van por debajo.
 *
 * Es la **única cifra de la pantalla que no depende del mes elegido**: mide
 * vehículos sin venta, o sea los que todavía se pueden corregir. Cambiar de mes
 * no la mueve, y por eso su nota al pie lo dice.
 */
export function BudgetVarianceCard({ data }: { data: BudgetVarianceData }) {
  const shown = data.rows.slice(0, VARIANCE_CARD_ROWS)
  const max = Math.max(1, ...data.rows.map((r) => Math.abs(r.varianceUsd)))

  return (
    <FinanceCard
      panelId="desviacion"
      title="Desviación presupuestaria"
      headerMeta={
        <span className="text-[0.7188rem] text-(--color-ink-faint)">
          {data.rows.length === 0
            ? 'sin vehículos medibles'
            : `${data.overBudget} de ${data.rows.length} se pasaron`}
        </span>
      }
      info={{
        label: 'Desviación presupuestaria',
        subtitle: 'Se mide en curso, no al cierre',
        paragraphs: [
          'Compara lo que se cotizó contra lo que se lleva gastado en vehículos que todavía no se vendieron. Es la única cifra de esta pantalla que no depende del mes elegido: sirve para frenar un sobrecosto mientras todavía se puede hacer algo.',
          'No existe una columna de "presupuesto" en la base. El presupuesto de un vehículo sin venta es el total de su última cotización activa — es la misma referencia que usa el aviso "Gasto por encima de lo previsto" (el trigger notify_expense_over_budget) y la que get_vehicle_margin ya llama "desviación presupuestaria".',
        ],
        bullets: [
          {
            k: 'Cotizado',
            v: 'Total de la última cotización activa del vehículo. Si tiene varias, manda la más reciente.',
          },
          {
            k: 'Costo real',
            v: 'Suma de gastos vivos a la fecha. Va a seguir subiendo hasta la entrega.',
          },
          {
            k: 'Sin cotización',
            v: 'Un vehículo sin cotización activa no aparece: no hay contra qué comparar.',
          },
          {
            k: 'Sin gasto',
            v: 'Un vehículo que todavía no gastó nada tampoco aparece: no se desvió de nada, y su barra se comería la escala.',
          },
        ],
      }}
      footer="Cotizado − costo real de los vehículos en curso. A la izquierda, los que ya se pasaron. No cambia al cambiar de mes."
    >
      {data.rows.length === 0 ? (
        <p className="flex flex-1 items-center text-sm text-(--color-ink-faint)">
          Ningún vehículo sin venta tiene a la vez cotización activa y gasto
          cargado, que es lo que hace falta para comparar.
        </p>
      ) : (
        <div className="mt-4 flex flex-1 flex-col justify-between gap-2.5">
          {shown.map((row) => {
            const over = row.varianceUsd < 0
            const width = (Math.abs(row.varianceUsd) / max) * 50
            return (
              <div
                key={row.vehicleId}
                className="grid grid-cols-[minmax(0,1fr)_4.625rem] items-center gap-3"
              >
                <div className="min-w-0">
                  <span className="block truncate text-[0.7812rem] text-(--color-ink-soft)">
                    {row.name}
                  </span>
                  <span className="relative mt-1.5 block h-2.5 rounded-sm bg-(--color-surface-2)">
                    <span className="absolute inset-y-0 left-1/2 w-px bg-(--color-line-strong)" />
                    <span
                      className={cn(
                        'absolute top-0 h-2.5 rounded-sm',
                        over ? 'bg-(--color-rust)' : 'bg-(--color-pine)',
                      )}
                      style={{
                        left: over ? `${50 - width}%` : '50%',
                        width: `${Math.max(width, 1)}%`,
                      }}
                    />
                  </span>
                </div>
                <span
                  className={cn(
                    'tabular text-right text-[0.7812rem] font-medium',
                    over
                      ? 'text-(--color-rust-ink)'
                      : 'text-(--color-pine-ink)',
                  )}
                >
                  {signedUsd(row.varianceUsd)}
                </span>
              </div>
            )
          })}

          {data.rows.length > shown.length && (
            <p className="text-xs text-(--color-ink-faint)">
              Mostrando los {shown.length} de mayor desviación; el detalle los
              lista todos.
            </p>
          )}

          {data.withoutQuote > 0 && (
            <p className="text-xs text-(--color-ink-faint)">
              {data.withoutQuote}{' '}
              {data.withoutQuote === 1
                ? 'vehículo con gasto queda fuera por no tener'
                : 'vehículos con gasto quedan fuera por no tener'}{' '}
              cotización activa.
            </p>
          )}
        </div>
      )}
    </FinanceCard>
  )
}
