import Link from 'next/link'
import { Receipt, User } from 'lucide-react'
import { MoneyTotals } from '../costos/money-totals'
import { PurchasesPanel } from '../costos/purchases-panel'
import {
  isPartCurrency,
  sumByCurrency,
  type PartCurrency,
} from '../../lib/money'
import type { ComprasData, PurchaseRow } from '../../types'

function moneyOf(purchases: readonly PurchaseRow[]) {
  return sumByCurrency(
    purchases.map((p) => ({
      amount: typeof p.values.total === 'number' ? p.values.total : null,
      currency: (isPartCurrency(p.values.currency)
        ? p.values.currency
        : 'USD') as PartCurrency,
    })),
  )
}

/**
 * `/repuestos/compras`: la hoja «compras realizadas» **agrupada por vehículo**,
 * como en el Excel. Cada bloque es la hoja editable de ese vehículo (la misma de la
 * sección «Compras y pagos» del proyecto: `PurchasesPanel`) con el **total por
 * moneda** en su encabezado; arriba, el total de la página.
 *
 * No es una vista de márgenes (esa queda fuera de alcance, §13): sólo lo gastado.
 * El margen de un vehículo está en su proyecto.
 *
 * Server Component: los datos ya vienen leídos con `parts.cost.read` (la página
 * hace `notFound()` sin ella); sólo cada hoja es de cliente.
 */
export function ComprasScreen({
  data,
  canWrite,
}: {
  data: ComprasData
  canWrite: boolean
}) {
  const pageTotals = moneyOf(data.groups.flatMap((g) => g.purchases))

  return (
    <div className="min-w-0 space-y-6">
      <div
        data-compras-page-total
        className="card flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-[13px]"
      >
        <span className="inline-flex items-center gap-2 text-(--color-ink-soft)">
          <Receipt size={15} aria-hidden />
          Total de los {data.groups.length} vehículo(s) de esta página, moneda
          por moneda
        </span>
        <MoneyTotals
          totals={pageTotals}
          rate={data.exchangeRate}
          emptyText="Sin totales cargados"
        />
      </div>

      {data.groups.map((group) => (
        <section
          key={group.projectId}
          data-compras-group={group.projectId}
          aria-label={`Compras de ${group.vehicle.label}`}
          className="min-w-0 space-y-2"
        >
          <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <Link
                href={`/repuestos/proyectos/${group.projectId}`}
                className="text-[14px] font-semibold text-(--color-ink) underline-offset-2 hover:text-(--color-copper) hover:underline"
              >
                {group.vehicle.label}
              </Link>
              {group.vehicle.lot && (
                <span className="tabular text-[11.5px] text-(--color-ink-faint)">
                  Lote {group.vehicle.lot}
                </span>
              )}
              {group.vehicle.vin && (
                <span className="font-mono text-[11.5px] text-(--color-ink-soft)">
                  {group.vehicle.vin}
                </span>
              )}
              <span className="inline-flex items-center gap-1 text-[12px] text-(--color-ink-soft)">
                <User size={12} aria-hidden />
                {group.clientName}
              </span>
              {group.closed && <span className="badge">Cerrado</span>}
            </div>
            <span className="text-[13px]" data-compras-group-total>
              <MoneyTotals
                totals={moneyOf(group.purchases)}
                rate={data.exchangeRate}
                emptyText="Sin totales cargados"
              />
            </span>
          </header>

          <PurchasesPanel
            projectId={group.projectId}
            purchases={group.purchases}
            supplierOptions={data.supplierOptions}
            itemOptions={group.itemOptions}
            canEdit={canWrite}
            rate={data.exchangeRate}
          />
        </section>
      ))}
    </div>
  )
}
