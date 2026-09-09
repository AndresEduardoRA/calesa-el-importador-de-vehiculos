import { fmtUsd } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import type { OwnerCommittedMoney } from '@/features/dashboard/queries/owner-committed'

/**
 * "Plata comprometida": gastos ya registrados en vehículos sin venta. El número
 * y su desglose salen de `getOwnerCommittedMoney()` tal cual — es el mismo dato
 * que muestra el panel de inicio, no una segunda derivación.
 *
 * ⚠ **Sin la curva de seis meses del mockup, a propósito.** Dibujarla exigiría
 * saber, para cada mes pasado, **qué vehículos estaban sin vender en ese
 * momento**, y eso el schema no lo guarda: `sales` tiene la fecha de la venta
 * de los que ya se vendieron, pero un vehículo vendido en julio estuvo
 * comprometido en mayo y hoy no aparece en la lista. La única serie derivable
 * de verdad —"de la plata parada HOY, cuánta ya se había gastado a fin de cada
 * mes"— es una cantidad distinta que se leería como la del mockup. Un número
 * inventado es peor que un gráfico menos; el desglose externo/interno ocupa su
 * lugar.
 */
export function CommittedMoneyCard({ data }: { data: OwnerCommittedMoney }) {
  return (
    <FinanceCard
      panelId="comprometida"
      title="Plata comprometida"
      info={{
        label: 'Plata comprometida',
        subtitle: 'Es un proxy, no un número contable',
        paragraphs: [
          'Suma los gastos ya registrados en vehículos que todavía no tienen una venta cargada. Sirve para saber cuánta plata está parada en el patio, pero no es un estado de resultados.',
          'No hay serie histórica de este número: para dibujarla habría que saber qué vehículos estaban sin vender en cada mes pasado, y eso la base no lo guarda.',
        ],
        bullets: [
          {
            k: 'No descuenta pagos',
            v: 'Los anticipos y pagos recibidos no se restan de este total.',
          },
          {
            k: 'Son gastos hechos',
            v: 'No incluye compromisos futuros ni presupuestos abiertos.',
          },
          {
            k: '"Sin venta"',
            v: 'Significa que no hay venta cargada, no necesariamente que el vehículo no se vendió.',
          },
          {
            k: 'No depende del mes',
            v: 'Es la foto de hoy: mirar un mes cerrado no la cambia.',
          },
        ],
      }}
      footer="Gastos ya hechos en vehículos sin venta registrada. No descuenta los pagos recibidos ni incluye compromisos futuros."
    >
      {!data.hasAccess ? (
        <p className="flex flex-1 items-center text-sm text-(--color-ink-faint)">
          Tu perspectiva actual no incluye la lectura de gastos de logística.
        </p>
      ) : (
        <div className="flex flex-1 flex-col">
          <p className="tabular mt-3.5 text-[2rem] leading-none font-semibold text-(--color-copper-ink)">
            {fmtUsd(data.totalUsd)}
          </p>
          <p className="mt-2 text-[0.7812rem] text-(--color-ink-faint)">
            en {data.vehicleCount}{' '}
            {data.vehicleCount === 1 ? 'vehículo' : 'vehículos'} sin venta
            registrada
          </p>

          <div className="mt-5 divide-y divide-(--color-line) border-t border-(--color-line) text-sm">
            <div className="flex items-baseline justify-between gap-3 py-2">
              <span className="text-(--color-ink-faint)">Gasto externo</span>
              <span className="tabular font-medium">
                {fmtUsd(data.externalUsd)}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-3 py-2">
              <span className="text-(--color-ink-faint)">
                Interno · chapería propia
              </span>
              <span className="tabular font-medium">
                {fmtUsd(data.internalUsd)}
              </span>
            </div>
          </div>

          {data.truncated && (
            <p className="mt-3 text-xs text-(--color-ink-faint)">
              Hay más gastos de los que se sumaron acá: el total está
              incompleto.
            </p>
          )}
        </div>
      )}
    </FinanceCard>
  )
}
