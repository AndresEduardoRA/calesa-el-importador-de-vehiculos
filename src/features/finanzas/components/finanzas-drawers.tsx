import { fmtDate, fmtUsd } from '@/lib/utils'
import { monthLabel } from '@/features/dashboard/lib/bolivia-month'
import { SectionDrawer } from '@/features/dashboard/components/section-drawer'
import { vehicleHref } from '@/features/dashboard/lib/admin-alert-display'
import type { OwnerCommittedMoney } from '@/features/dashboard/queries/owner-committed'
import { DetailList, type DetailRow } from './detail-list'
import { signedUsd } from './budget-variance-card'
import { amountTone, type Tone } from '../lib/tone'
import type { BudgetVarianceData } from '../queries/budget-variance'
import type { ExpenseBreakdownData } from '../queries/expense-breakdown'
import type { MonthPaymentsData } from '../queries/month-payments'
import type { MonthlyProfitData } from '../queries/monthly-profit'
import type { ReceivablesData } from '../queries/receivables'
import type { PaymentBucket } from '../lib/payment-buckets'

const PAYMENT_TONE: Record<PaymentBucket['key'], Tone> = {
  confirmados: 'pine',
  'por-confirmar': 'amber',
  devoluciones: 'rust',
  retenidos: 'neutral',
}

/**
 * Los seis drawers de detalle, montados fuera de la grilla.
 *
 * Reusa `SectionDrawer` del panel tal cual —mismo `?panel=` en la URL, mismo
 * `Drawer` por la izquierda, mismo Back que cierra— y le pasa el contenido ya
 * renderizado en el servidor como `children`. Ninguno lleva pie: no existe un
 * listado de ventas, de gastos ni de pagos en la app, así que el detalle
 * ampliado vive acá adentro, que es el único lugar donde existe. La única
 * excepción es "Plata comprometida", cuyo detalle por vehículo sí tiene página
 * de destino natural (la ficha de cada vehículo, ya enlazada fila por fila).
 */
export function FinanzasDrawers({
  month,
  profit,
  variance,
  expenses,
  committed,
  receivables,
  payments,
}: {
  month: string
  profit: MonthlyProfitData
  variance: BudgetVarianceData
  expenses: ExpenseBreakdownData
  committed: OwnerCommittedMoney
  receivables: ReceivablesData
  payments: MonthPaymentsData
}) {
  const label = monthLabel(month)

  const profitRows: DetailRow[] = [...profit.series]
    .reverse()
    .map<DetailRow>((m) => ({
      key: m.month,
      left: monthLabel(m.month),
      sub:
        m.salesCount === 0
          ? 'Sin ventas cerradas'
          : `${m.salesCount} ${m.salesCount === 1 ? 'vehículo vendido' : 'vehículos vendidos'}${m.rowsWithoutPrice > 0 ? ` · ${m.rowsWithoutPrice} sin precio` : ''}`,
      right: m.salesCount === 0 ? '—' : fmtUsd(m.profitUsd),
      ...(m.salesCount > 0
        ? { rightSub: `promedio ${fmtUsd(m.profitUsd / m.salesCount)}` }
        : {}),
      tone: m.salesCount === 0 ? 'neutral' : amountTone(m.profitUsd),
    }))

  const varianceRows = variance.rows.map<DetailRow>((row) => ({
    key: row.vehicleId,
    left: row.name,
    sub: `Lote ${row.lot}`,
    right: signedUsd(row.varianceUsd),
    rightSub: `cot. ${fmtUsd(row.quotedUsd)} · real ${fmtUsd(row.realCostUsd)}`,
    tone: amountTone(row.varianceUsd),
    href: vehicleHref(row.vehicleId),
  }))

  const expenseRows = expenses.rows.map<DetailRow>((row) => ({
    key: row.categoryId,
    left: row.label,
    sub:
      row.kind === 'internal'
        ? 'Interno · chapería propia'
        : 'Externo · factura de tercero',
    right: fmtUsd(row.totalUsd),
    rightSub:
      expenses.totalUsd > 0
        ? `${Math.round((row.totalUsd / expenses.totalUsd) * 100)}% del mes · ${row.count} ${row.count === 1 ? 'gasto' : 'gastos'}`
        : `${row.count} ${row.count === 1 ? 'gasto' : 'gastos'}`,
    tone: 'copper',
  }))

  const committedRows = committed.byVehicle.map<DetailRow>((row) => ({
    key: row.vehicleId,
    left: row.name,
    sub: `Lote ${row.lot}`,
    right: fmtUsd(row.totalUsd),
    rightSub: `ext. ${fmtUsd(row.externalUsd)} · int. ${fmtUsd(row.internalUsd)}`,
    tone: 'copper',
    href: vehicleHref(row.vehicleId),
  }))

  const receivableRows = receivables.rows.map<DetailRow>((row) => ({
    key: row.saleId,
    left: row.clientName,
    sub: `${row.vehicleName} · lote ${row.lot}`,
    right: fmtUsd(row.balanceUsd),
    rightSub: `${row.days} ${row.days === 1 ? 'día' : 'días'} · pagó ${fmtUsd(row.paidUsd)} de ${fmtUsd(row.salePriceUsd)}`,
    tone:
      row.bucketKey === 'viejo'
        ? 'rust'
        : row.bucketKey === 'vencido'
          ? 'amber'
          : 'copper',
    href: vehicleHref(row.vehicleId),
  }))

  const paymentRows = payments.rows.map<DetailRow>((row) => ({
    key: row.id,
    left: row.concept,
    sub: `${row.clientName} · ${row.vehicleName}`,
    right: row.amountUsd == null ? 'solo en Bs' : fmtUsd(row.amountUsd),
    rightSub: fmtDate(row.paymentDate),
    tone: PAYMENT_TONE[row.bucketKey],
  }))

  const closed = profit.byMonth.get(month)
  const closedRows = (closed?.rows ?? []).map<DetailRow>((row) => ({
    key: row.vehicleId,
    left: row.vehicleName,
    sub: `Lote ${row.lot} · ${fmtDate(row.saleDate)}`,
    right: row.marginUsd != null ? fmtUsd(row.marginUsd) : 'Sin precio',
    rightSub: `venta ${row.salePriceUsd != null ? fmtUsd(row.salePriceUsd) : '—'} · real ${fmtUsd(row.realCostUsd)}`,
    tone: amountTone(row.marginUsd),
    href: vehicleHref(row.vehicleId),
  }))

  return (
    <>
      <SectionDrawer id="ganancia" title="Ganancia por mes">
        <DetailList
          rows={profitRows}
          empty="No hay ventas cerradas en los últimos seis meses."
          note="El corte de mes es calendario Bolivia, no UTC: una venta del 31 a las 22:00 cuenta en ese mes. El promedio divide la ganancia entre las ventas del mes, incluidas las que no tienen precio cargado y por eso no suman."
        />
      </SectionDrawer>

      <SectionDrawer
        id="desviacion"
        title="Desviación presupuestaria · en curso"
      >
        <DetailList
          rows={varianceRows}
          empty="Ningún vehículo sin venta tiene a la vez cotización activa y gasto cargado."
          note="Cotizado de la última cotización activa contra la suma de gastos vivos, en vehículos sin venta registrada. No depende del mes elegido. Quedan fuera los que no tienen cotización activa (no hay contra qué comparar) y los que todavía no gastaron nada."
        />
      </SectionDrawer>

      <SectionDrawer id="categorias" title={`Gasto por categoría · ${label}`}>
        <DetailList
          rows={expenseRows}
          empty={`No hay gastos cargados con fecha en ${label}.`}
          note="Los montos en bolivianos se convierten con el tipo de cambio guardado en cada gasto (columna generada), no con el TC de hoy: el resultado de un vehículo ya entregado no se mueve si el TC de referencia se corrige después."
        />
      </SectionDrawer>

      <SectionDrawer
        id="comprometida"
        title={`Plata comprometida · ${fmtUsd(committed.totalUsd)}`}
        size="xl"
      >
        <DetailList
          rows={committedRows}
          empty="Ningún vehículo sin venta tiene gastos cargados."
          note={`Los ${committedRows.length} vehículos de mayor gasto${committed.vehiclesTruncated ? ` de los ${committed.vehicleCount} que aportan al total` : ''}. No descuenta pagos recibidos ni incluye compromisos futuros.`}
        />
      </SectionDrawer>

      <SectionDrawer
        id="por-cobrar"
        title={`Por cobrar · ${fmtUsd(receivables.totalUsd)}`}
        size="xl"
      >
        <DetailList
          rows={receivableRows}
          empty="No hay ventas con saldo abierto."
          note="Saldo = precio de venta − pagos confirmados sin devolución. Un pago sin confirmar no descuenta, y uno devuelto tampoco: esa plata volvió al cliente. La antigüedad se cuenta desde la fecha de venta, más viejo primero."
        />
      </SectionDrawer>

      <SectionDrawer id="pagos" title={`Pagos de ${label}`} size="xl">
        <DetailList
          rows={paymentRows}
          empty={`No hay pagos con fecha en ${label}.`}
          note="Un pago solo descuenta del saldo cuando admin o dueño lo confirma. Las devoluciones no revierten la venta: se muestran por el monto devuelto, no por el pago entero."
        />
      </SectionDrawer>

      <SectionDrawer id="cerrados" title={`Cerrados de ${label}`} size="xl">
        <DetailList
          rows={closedRows}
          empty={`${label} todavía no registra ventas cerradas.`}
          note="Margen = precio de venta − costo real, tal como lo devuelve el cálculo de la ficha del vehículo. Un vehículo con dos ventas en el mes cuenta una sola vez, por la más reciente."
        />
      </SectionDrawer>
    </>
  )
}
