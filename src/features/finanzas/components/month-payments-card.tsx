import { cn, fmtUsd } from '@/lib/utils'
import { FinanceCard } from './finance-card'
import { TONE_FILL, TONE_TEXT, type Tone } from '../lib/tone'
import type { MonthPaymentsData } from '../queries/month-payments'
import type { PaymentBucket } from '../lib/payment-buckets'

const SUBTITLE: Record<PaymentBucket['key'], string> = {
  confirmados: 'validados por admin o dueño · descuentan del saldo',
  'por-confirmar': 'cargados por el asesor · no descuentan',
  devoluciones: 'solicitadas, parciales y hechas',
  retenidos: 'anticipos de reservas perdidas',
}

/**
 * Los pagos del mes en sus cuatro estados. La partición es mutuamente
 * excluyente (`splitPayments`), así que los cuatro montos se pueden leer juntos
 * sin que ninguna plata esté contada dos veces — un pago confirmado con
 * devolución parcial suma **una** vez, por lo devuelto.
 */
export function MonthPaymentsCard({
  data,
  monthLabel,
}: {
  data: MonthPaymentsData
  monthLabel: string
}) {
  const empty = data.buckets.every((b) => b.count === 0)

  return (
    <FinanceCard
      panelId="pagos"
      title="Pagos del mes"
      headerMeta={
        <span className="tabular text-[0.9375rem] font-medium">
          {fmtUsd(data.totalUsd)}
        </span>
      }
      info={{
        label: 'Estados de un pago',
        subtitle: 'Confirmación, devolución y retención',
        paragraphs: [
          'Un pago nace sin confirmar. Admin o dueño lo confirma y recién ahí descuenta del saldo del cliente. Las devoluciones son un estado del propio pago, no un pago negativo.',
          'Los cuatro estados son una partición: cada pago del mes cae en exactamente uno. El estado de devolución manda sobre la confirmación — si no, un pago confirmado con devolución parcial contaría entero como cobrado y otra vez como devuelto.',
        ],
        bullets: [
          {
            k: 'Confirmado',
            v: 'Validado por admin o dueño. Descuenta del saldo del cliente.',
          },
          {
            k: 'Por confirmar',
            v: 'Cargado por el asesor, esperando validación. No descuenta.',
          },
          {
            k: 'Devoluciones',
            v: 'Solicitada, parcial o completa. Suma el monto devuelto (refund_amount_usd), no el pago entero.',
          },
          {
            k: 'Retenido',
            v: 'Anticipo de una reserva que no ganó y queda a favor de la casa.',
          },
          {
            k: 'Moneda',
            v: 'Un pago cargado solo en bolivianos no se puede convertir: la fila no guarda el tipo de cambio con el que se hizo. Esos no suman, se cuentan aparte.',
          },
        ],
      }}
      footer={
        data.rowsWithoutUsd > 0
          ? `${data.rowsWithoutUsd} ${data.rowsWithoutUsd === 1 ? 'pago está cargado' : 'pagos están cargados'} solo en bolivianos y no suman: la fila no guarda el tipo de cambio con el que se hizo.`
          : undefined
      }
    >
      {empty ? (
        <p className="flex flex-1 items-center text-sm text-(--color-ink-faint)">
          No hay pagos con fecha en {monthLabel}.
        </p>
      ) : (
        <div className="mt-3.5 flex flex-1 flex-col justify-between">
          {data.buckets.map((bucket) => (
            <div
              key={bucket.key}
              className="flex items-baseline justify-between gap-3 border-t border-(--color-line) py-2.5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    TONE_FILL[bucket.tone as Tone],
                  )}
                />
                <div className="min-w-0">
                  <p className="truncate text-[0.8125rem]">
                    {bucket.label}
                    <span className="ml-1.5 text-(--color-ink-faint)">
                      {bucket.count}
                    </span>
                  </p>
                  <p className="truncate text-[0.7188rem] text-(--color-ink-faint)">
                    {SUBTITLE[bucket.key]}
                  </p>
                </div>
              </div>
              <span
                className={cn(
                  'tabular shrink-0 text-[0.8125rem] font-medium',
                  bucket.count === 0
                    ? 'text-(--color-ink-faint)'
                    : bucket.tone === 'neutral'
                      ? 'text-(--color-ink)'
                      : TONE_TEXT[bucket.tone as Tone],
                )}
              >
                {fmtUsd(bucket.totalUsd)}
              </span>
            </div>
          ))}
        </div>
      )}
    </FinanceCard>
  )
}
