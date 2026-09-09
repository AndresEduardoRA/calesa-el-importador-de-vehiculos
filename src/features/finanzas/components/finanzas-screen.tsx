import Link from 'next/link'
import { Lock } from 'lucide-react'
import { EmptyState } from '@/components/ui/ui'
import { monthLabel, shiftMonth } from '@/features/dashboard/lib/bolivia-month'
import { InfoModalButton } from '@/features/dashboard/components/info-modal-button'
import { getOwnerCommittedMoney } from '@/features/dashboard/queries/owner-committed'
import { BudgetVarianceCard } from './budget-variance-card'
import { ClosedSalesTable, sumClosed } from './closed-sales-table'
import { CommittedMoneyCard } from './committed-money-card'
import { ExpenseCategoryCard } from './expense-category-card'
import { FinanzasDrawers } from './finanzas-drawers'
import { MonthPaymentsCard } from './month-payments-card'
import { PeriodTabs } from './period-tabs'
import { ProfitByMonthCard } from './profit-by-month-card'
import { ReceivablesAgingCard } from './receivables-aging-card'
import { buildFinanceHeadline } from '../lib/finance-headline'
import { MONTH_PARAM } from '../lib/month-param'
import { getBudgetVariance } from '../queries/budget-variance'
import { getExpenseBreakdown } from '../queries/expense-breakdown'
import { getMonthPayments } from '../queries/month-payments'
import { getMonthlyProfit } from '../queries/monthly-profit'
import { getReceivables } from '../queries/receivables'

/** `'2026-08'` → `'agosto'`: el nombre sin el año, para las pestañas. */
function monthName(month: string): string {
  return monthLabel(month).split(' ')[0] ?? monthLabel(month)
}

/** El separador con título de sección del mockup. */
function SectionDivider({ label }: { label: string }) {
  return (
    <div className="mt-8 mb-3.5 flex items-center gap-3">
      <span className="text-[0.6875rem] font-semibold tracking-[0.16em] uppercase text-(--color-ink-faint)">
        {label}
      </span>
      <span className="h-px flex-1 bg-(--color-line)" />
    </div>
  )
}

/**
 * La pantalla de `/finanzas`.
 *
 * Server Component dueño de sus consultas, como las vistas del panel. Todo lo
 * que no depende entre sí sale en un `Promise.all`; la desviación
 * presupuestaria es la única encadenada, porque se arma **sobre** los vehículos
 * que ya trajo `getOwnerCommittedMoney()` en vez de volver a leerlos.
 *
 * Dos grupos de cifras conviven acá y la UI los distingue con palabras, no solo
 * con posición: las **del mes elegido** (ganancia, gasto por categoría, pagos,
 * cerrados) y las **de hoy** (desviación en curso, plata comprometida, por
 * cobrar), que no cambian al mirar un mes cerrado.
 */
export async function FinanzasScreen({
  month,
  currentMonth,
}: {
  month: string
  currentMonth: string
}) {
  const [profit, expenses, committed, receivables, payments] =
    await Promise.all([
      getMonthlyProfit(currentMonth),
      getExpenseBreakdown(month),
      getOwnerCommittedMoney(),
      getReceivables(),
      getMonthPayments(month),
    ])

  const variance = await getBudgetVariance(committed.byVehicle)

  if (!profit.hasMarginAccess) {
    return (
      <EmptyState
        icon={<Lock size={32} />}
        title="Sin acceso a los márgenes"
        description="Tu perspectiva actual no incluye la lectura de márgenes, así que no hay ganancia, desviación ni cerrados que mostrar."
      />
    )
  }

  const closed = profit.byMonth.get(month)
  const closedRows = closed?.rows ?? []
  const totals = sumClosed(closedRows)
  const label = monthLabel(month)
  const previousMonth = shiftMonth(currentMonth, -1)

  const headline = buildFinanceHeadline({
    month,
    isCurrentMonth: month === currentMonth,
    closedSales: closedRows.length,
    quotedRows: totals.quotedRows,
    quotedUsd: totals.quotedUsd,
    quotedRealCostUsd: totals.quotedRealCostUsd,
    profitUsd: closed?.totalMarginUsd ?? 0,
    monthExpenseUsd: expenses.totalUsd,
    receivableUsd: receivables.totalUsd,
    committedUsd: committed.totalUsd,
    committedVehicles: committed.vehicleCount,
    overBudget: variance.overBudget,
    measuredInProgress: variance.rows.length,
  })

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="max-w-2xl">
          <p className="text-[0.6875rem] font-semibold tracking-[0.16em] uppercase text-(--color-copper-ink)">
            {headline.periodLabel}
          </p>
          <h1 className="mt-2.5 text-[1.75rem] leading-tight font-semibold tracking-tight text-pretty">
            {headline.titular}
          </h1>
          <p className="mt-2.5 text-sm text-pretty text-(--color-ink-soft)">
            {headline.bajada}
          </p>
        </div>
        <PeriodTabs
          current={month}
          currentMonth={currentMonth}
          options={[
            {
              month: previousMonth,
              name: monthName(previousMonth),
              state: 'cerrado',
            },
            {
              month: currentMonth,
              name: monthName(currentMonth),
              state: 'en curso',
            },
          ]}
        />
      </div>

      <div className="mt-5 flex justify-end">
        <InfoModalButton
          label="De dónde sale cada número"
          subtitle="Seis tarjetas, cuatro tablas distintas"
          paragraphs={[
            'Todo se muestra en dólares. Los gastos cargados en bolivianos se convierten con el tipo de cambio guardado en cada gasto, no con el TC de hoy: el resultado de un vehículo ya entregado no se mueve si el TC de referencia se corrige después. Los pagos son la excepción y se dice donde corresponde — su fila no guarda ningún TC, así que un pago cargado solo en bolivianos no se puede convertir.',
            'Tres de las seis tarjetas no dependen del mes elegido: desviación presupuestaria, plata comprometida y por cobrar son la foto de hoy. Cambiar de período no las mueve, y su nota al pie lo dice.',
          ]}
          bullets={[
            {
              k: 'Ganancia del mes',
              v: 'Suma de precio de venta − costo real de los vehículos con venta registrada en el mes. Sale del mismo cálculo que la ficha del vehículo.',
            },
            {
              k: 'Desviación',
              v: 'Cotizado − costo real en vehículos SIN venta. El "presupuesto" es el total de la última cotización activa: no existe una columna de presupuesto en la base.',
            },
            {
              k: 'Gasto del mes',
              v: 'Gastos vivos con fecha en el mes, de cualquier vehículo, externos e internos.',
            },
            {
              k: 'Comprometido',
              v: 'Gastos acumulados en vehículos que todavía no tienen venta cargada. Es un proxy, no un número contable.',
            },
            {
              k: 'Por cobrar',
              v: 'Precio de venta − pagos confirmados sin devolución, sobre ventas con saldo abierto.',
            },
            {
              k: 'Pagos del mes',
              v: 'Los cuatro estados en que puede estar un pago, en una partición: ninguna plata se cuenta dos veces.',
            },
          ]}
        />
      </div>

      <SectionDivider label="Resultado" />
      <div className="flex flex-wrap gap-4">
        <ProfitByMonthCard data={profit} selectedMonth={month} />
        <BudgetVarianceCard data={variance} />
      </div>

      <SectionDivider label="Costos" />
      <div className="flex flex-wrap gap-4">
        <ExpenseCategoryCard data={expenses} monthLabel={label} />
        <CommittedMoneyCard data={committed} />
      </div>

      <SectionDivider label="Cobranza" />
      <div className="flex flex-wrap gap-4">
        <ReceivablesAgingCard data={receivables} />
        <MonthPaymentsCard data={payments} monthLabel={label} />
      </div>

      <SectionDivider label="Cerrados" />
      <ClosedSalesTable
        rows={closedRows}
        monthLabel={label}
        rowsWithoutPrice={closed?.rowsWithoutPrice ?? 0}
        truncated={closed?.truncated ?? false}
        emptyAction={
          month === currentMonth ? (
            <Link
              href={`/finanzas?${MONTH_PARAM}=${previousMonth}`}
              className="btn btn-secondary btn-sm mt-1"
            >
              Ver {monthName(previousMonth)}
            </Link>
          ) : undefined
        }
      />

      <FinanzasDrawers
        month={month}
        profit={profit}
        variance={variance}
        expenses={expenses}
        committed={committed}
        receivables={receivables}
        payments={payments}
      />
    </>
  )
}
