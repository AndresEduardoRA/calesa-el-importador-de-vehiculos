import { cn, fmtUsd } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import { TONE_FILL, TONE_TEXT, barWidth } from '../lib/tone'
import type { ReceivablesData } from '../queries/receivables'

/**
 * Saldo abierto repartido por antigüedad. Los cuatro tramos se dibujan siempre,
 * incluso en cero: son tramos fijos y que uno "desaparezca" sería
 * indistinguible de que no se consultó.
 *
 * Los cortes **no son 30/60/90** y el porqué está en `lib/aging.ts` y en el
 * modal "?": el cobro de esta casa es una escalera de cuatro pagos separados
 * ~8 días, así que un plan completo cierra en torno a un mes.
 */
export function ReceivablesAgingCard({ data }: { data: ReceivablesData }) {
  const max = Math.max(1, ...data.buckets.map((b) => b.totalUsd))

  return (
    <FinanceCard
      panelId="por-cobrar"
      title="Por cobrar, por antigüedad"
      wide
      headerMeta={
        <span className="tabular text-[0.9375rem] font-medium">
          {fmtUsd(data.totalUsd)}
        </span>
      }
      info={{
        label: 'Por cobrar',
        subtitle: 'Solo los pagos confirmados descuentan',
        paragraphs: [
          'El saldo de cada venta es el precio menos los pagos confirmados. Un pago que el asesor cargó pero que admin todavía no confirmó no reduce la deuda: aparece aparte, en "Pagos del mes → Por confirmar". Un pago devuelto tampoco descuenta — esa plata volvió al cliente.',
          'Los tramos no son 30/60/90. El cobro acá es una escalera de cuatro pagos (Reserva, Cuota 1, Cuota 2, Saldo final) separados unos 8 días entre sí: un plan completo cierra en torno a un mes, no en un trimestre. Con cortes trimestrales, un cliente al día y uno que ya venció el saldo final caerían en el mismo tramo.',
          'La antigüedad se mide desde la fecha de venta, no desde el último pago: un cliente que paga en cuotas al día igual envejece de tramo.',
        ],
        bullets: [
          {
            k: 'Al día · ≤ 15 d',
            v: 'Todavía no llegó ni a la segunda cuota. Nada que reclamar.',
          },
          {
            k: 'En plan · 16–30 d',
            v: 'El plan está corriendo y el saldo final todavía no venció.',
          },
          {
            k: 'Se pasó · 31–45 d',
            v: 'Ya pasó el plan completo. Acá empieza el seguimiento; conviene un recordatorio agendado.',
          },
          {
            k: '+ 45 días',
            v: 'Deuda vieja: ya no es demora, suele ser una venta con problema.',
          },
          {
            k: 'Devoluciones',
            v: 'No revierten la venta. Como esa plata volvió, tampoco siguen descontando del saldo.',
          },
        ],
      }}
      footer="Saldo = precio de venta − pagos confirmados sin devolución. Antigüedad desde la fecha de venta. No cambia al cambiar de mes."
    >
      <div className="mt-4 flex flex-1 flex-col justify-between gap-3.5">
        {data.buckets.map((bucket) => (
          <div
            key={bucket.key}
            className="grid grid-cols-[minmax(0,1fr)_5.125rem] items-center gap-3"
          >
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[0.7812rem] text-(--color-ink-soft)">
                  {bucket.label}
                </span>
                <span className="shrink-0 text-[0.7188rem] text-(--color-ink-faint)">
                  {bucket.count} {bucket.count === 1 ? 'venta' : 'ventas'}
                </span>
              </div>
              <span className="mt-1.5 block h-2.5 rounded-full bg-(--color-surface-2)">
                <span
                  className={cn(
                    'block h-2.5 rounded-full',
                    TONE_FILL[bucket.tone],
                  )}
                  style={{ width: barWidth(bucket.totalUsd, max) }}
                />
              </span>
            </div>
            <span
              className={cn(
                'tabular text-right text-[0.7812rem] font-medium',
                bucket.tone === 'neutral'
                  ? 'text-(--color-ink)'
                  : TONE_TEXT[bucket.tone],
              )}
            >
              {fmtUsd(bucket.totalUsd)}
            </span>
          </div>
        ))}

        {data.openCount === 0 && (
          <p className="text-xs text-(--color-ink-faint)">
            No hay ventas con saldo abierto
            {data.settledCount > 0
              ? `: las ${data.settledCount} de la ventana están cobradas.`
              : ' en la ventana consultada.'}
          </p>
        )}

        {(data.withoutPrice > 0 || data.withoutVehicle > 0) && (
          <p className="text-xs text-(--color-ink-faint)">
            {data.withoutPrice > 0 &&
              `${data.withoutPrice} ${data.withoutPrice === 1 ? 'venta queda fuera por no tener precio cargado' : 'ventas quedan fuera por no tener precio cargado'}. `}
            {data.withoutVehicle > 0 &&
              `${data.withoutVehicle} ${data.withoutVehicle === 1 ? 'venta perdió su vehículo' : 'ventas perdieron su vehículo'} y no se le pueden atribuir pagos.`}
          </p>
        )}
      </div>
    </FinanceCard>
  )
}
