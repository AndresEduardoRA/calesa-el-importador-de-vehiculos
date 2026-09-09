import { cn, fmtUsd } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import { barWidth } from '../lib/tone'
import type { ExpenseBreakdownData } from '../queries/expense-breakdown'

/** Las que entran en la tarjeta. El drawer lista todas. */
const CARD_ROWS = 8

/**
 * Gasto del mes por categoría del catálogo, en barras.
 *
 * El color de la barra distingue **externo** (factura de un tercero) de
 * **interno** (chapería propia). No es cosmético: son los dos `kind` de
 * `vehicle_expenses` y significan cosas distintas para la caja — el externo
 * sale de la empresa, el interno no.
 */
export function ExpenseCategoryCard({
  data,
  monthLabel,
}: {
  data: ExpenseBreakdownData
  monthLabel: string
}) {
  const shown = data.rows.slice(0, CARD_ROWS)
  const max = Math.max(1, ...data.rows.map((r) => r.totalUsd))

  return (
    <FinanceCard
      panelId="categorias"
      title="Gasto por categoría"
      wide
      headerMeta={
        <span className="tabular text-[0.9375rem] font-medium">
          {fmtUsd(data.totalUsd)}
        </span>
      }
      info={{
        label: 'Gasto por categoría',
        subtitle: 'Externo e interno se cuentan distinto',
        paragraphs: [
          'Cada gasto se imputa a un vehículo y a una categoría del catálogo, y entra en el mes por su fecha de gasto (calendario Bolivia), sin importar en qué mes se cargó ni de qué vehículo sea.',
          'La diferencia entre externo e interno no es cosmética: el externo es una factura de un tercero y exige empresa proveedora; el interno es mano de obra y repuestos de la chapería propia, sin factura y sin plata saliendo hacia afuera.',
        ],
        bullets: [
          {
            k: 'Externo',
            v: 'Factura de un tercero. Obligatoriamente lleva empresa asociada.',
          },
          {
            k: 'Interno',
            v: 'Chapería propia. No lleva empresa y no sale plata de caja hacia afuera.',
          },
          {
            k: 'Moneda',
            v: 'Un gasto en bolivianos guarda el tipo de cambio del día en la propia fila (amount_usd es una columna generada). El histórico no se recalcula si el TC de referencia cambia después.',
          },
          {
            k: 'Borrados',
            v: 'El borrado de un gasto es suave; los borrados no suman.',
          },
          {
            k: '"Otros"',
            v: 'Si esa categoría crece, conviene abrir una nueva en Configuración.',
          },
        ],
      }}
      footer={
        data.truncated
          ? 'Hay más gastos en el mes de los que se sumaron acá: el total está incompleto.'
          : undefined
      }
    >
      {!data.hasAccess ? (
        <p className="flex flex-1 items-center text-sm text-(--color-ink-faint)">
          Tu perspectiva actual no incluye la lectura de gastos de logística.
        </p>
      ) : data.rows.length === 0 ? (
        <p className="flex flex-1 items-center text-sm text-(--color-ink-faint)">
          No hay gastos cargados con fecha en {monthLabel}.
        </p>
      ) : (
        <>
          <div className="mt-4 flex flex-1 flex-col justify-between gap-2.5">
            {shown.map((row) => (
              <div
                key={row.categoryId}
                className="grid grid-cols-[minmax(0,1fr)_4.875rem] items-center gap-3"
              >
                <div className="min-w-0">
                  <span className="block truncate text-[0.7812rem] text-(--color-ink-soft)">
                    {row.label}
                  </span>
                  <span className="mt-1.5 block h-2.5 rounded-full bg-(--color-surface-2)">
                    <span
                      className={cn(
                        'block h-2.5 rounded-full',
                        row.kind === 'internal'
                          ? 'bg-(--color-copper-dark)'
                          : 'bg-(--color-copper)',
                      )}
                      style={{ width: barWidth(row.totalUsd, max) }}
                    />
                  </span>
                </div>
                <span className="tabular text-right text-[0.7812rem] font-medium">
                  {fmtUsd(row.totalUsd)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-(--color-ink-faint)">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-(--color-copper)" />
              Externo{' '}
              <span className="tabular text-(--color-ink)">
                {fmtUsd(data.externalUsd)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-sm bg-(--color-copper-dark)" />
              Interno · chapería propia{' '}
              <span className="tabular text-(--color-ink)">
                {fmtUsd(data.internalUsd)}
              </span>
            </span>
            {data.rows.length > shown.length && (
              <span>
                +{data.rows.length - shown.length}{' '}
                {data.rows.length - shown.length === 1
                  ? 'categoría más'
                  : 'categorías más'}
              </span>
            )}
          </div>
        </>
      )}
    </FinanceCard>
  )
}
