import Link from 'next/link'
import { Scale } from 'lucide-react'
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeadRow,
  TableRow,
} from '@/components/ui/table'
import { cn, fmtDate, fmtUsd } from '@/lib/utils'
import { vehicleHref } from '@/features/dashboard/lib/admin-alert-display'
import { InfoModalButton } from '@/features/dashboard/components/info-modal-button'
import { SectionDrawerButton } from '@/features/dashboard/components/section-drawer'
import type { ClosedSaleMargin } from '@/features/dashboard/queries/owner-margins'
import { signedUsd } from './budget-variance-card'
import { amountTone, TONE_TEXT } from '../lib/tone'

export interface ClosedTotals {
  /** Suma de los cotizados NO nulos. Cubre solo `quotedRows` filas. */
  quotedUsd: number
  /** Costo real de **todas** las filas. */
  realCostUsd: number
  saleUsd: number
  marginUsd: number
  /** Filas con cotización activa: el universo del par cotizado/desviación. */
  quotedRows: number
  /**
   * Costo real **solo de esas filas**. Es contra esto que hay que comparar
   * `quotedUsd`, no contra `realCostUsd`.
   */
  quotedRealCostUsd: number
}

/**
 * Suma de las columnas de la tabla.
 *
 * Dos reglas, y la segunda es la que no es obvia:
 *
 * 1. **Los nulos se saltean, no se cuentan como cero.** Una venta sin precio no
 *    aporta $0 al total de ventas: aporta nada, y el pie dice cuántas quedaron
 *    afuera.
 * 2. **El total de desviación se calcula sobre un universo cerrado.** Restar
 *    `quotedUsd − realCostUsd` a secas compara peras con manzanas: un vehículo
 *    sin cotización activa aporta costo real pero no aporta cotizado, así que
 *    el resultado se lee como "nos pasamos" cuando lo único que pasó es que
 *    faltan cotizaciones. En la base local eso daba −$9,937 de "sobrecosto" en
 *    agosto con 16 de 20 ventas sin cotización. Por eso se acumula aparte
 *    `quotedRealCostUsd`: el par comparable son esas dos columnas, sobre las
 *    mismas `quotedRows` filas.
 */
export function sumClosed(rows: ClosedSaleMargin[]): ClosedTotals {
  return rows.reduce<ClosedTotals>(
    (acc, row) => {
      const quoted = row.quotedTotalUsd
      return {
        quotedUsd: acc.quotedUsd + (quoted ?? 0),
        realCostUsd: acc.realCostUsd + row.realCostUsd,
        saleUsd: acc.saleUsd + (row.salePriceUsd ?? 0),
        marginUsd: acc.marginUsd + (row.marginUsd ?? 0),
        quotedRows: acc.quotedRows + (quoted != null ? 1 : 0),
        quotedRealCostUsd:
          acc.quotedRealCostUsd + (quoted != null ? row.realCostUsd : 0),
      }
    },
    {
      quotedUsd: 0,
      realCostUsd: 0,
      saleUsd: 0,
      marginUsd: 0,
      quotedRows: 0,
      quotedRealCostUsd: 0,
    },
  )
}

/** Desviación total del mes: solo sobre las filas que tienen cotización. */
export function closedVarianceUsd(totals: ClosedTotals): number | null {
  return totals.quotedRows === 0
    ? null
    : totals.quotedUsd - totals.quotedRealCostUsd
}

/** Encabezado de dos líneas: nombre de la columna y su fórmula. */
function head(title: string, formula?: string) {
  return (
    <span className="block">
      {title}
      {formula && (
        <span className="block text-[0.625rem] font-normal text-(--color-ink-faint)">
          {formula}
        </span>
      )}
    </span>
  )
}

/**
 * La tabla de cerrados del mes: de la promesa al resultado, columna por
 * columna.
 *
 * **Los nombres son los del schema, no los del panel de inicio.** Acá
 * "Desviación" es `cost_variance_usd` (cotizado − costo real) y "Margen" es
 * `margin_usd` (venta − costo real) — que es como los nombran
 * `get_vehicle_margin()` y `margin-card.tsx`. El panel de inicio llama "Margen"
 * a la desviación y "Ganancia" al margen; son etiquetas distintas para los
 * mismos dos números, así que las dos tablas llevan la fórmula en el
 * encabezado, que es lo que impide confundirlas.
 *
 * No se recalcula nada: los montos son los del RPC, vía `getOwnerMargins`.
 */
export function ClosedSalesTable({
  rows,
  monthLabel,
  rowsWithoutPrice,
  truncated,
  emptyAction,
}: {
  rows: ClosedSaleMargin[]
  monthLabel: string
  rowsWithoutPrice: number
  truncated: boolean
  /** CTA del estado vacío (p. ej. "Ver el mes anterior"). */
  emptyAction?: React.ReactNode
}) {
  const totals = sumClosed(rows)
  const variance = closedVarianceUsd(totals)
  const withoutQuote = rows.length - totals.quotedRows

  return (
    <section className="overflow-hidden rounded-2xl border border-(--color-line) bg-(--color-surface)">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4.5 pb-3.5">
        <h2 className="text-[0.9375rem] font-semibold">
          Cerrados de {monthLabel}
        </h2>
        <div className="flex shrink-0 items-center gap-2.5">
          <span className="text-xs text-(--color-ink-faint)">
            {rows.length === 0
              ? 'sin ventas'
              : `${rows.length} ${rows.length === 1 ? 'venta' : 'ventas'} · más recientes primero`}
          </span>
          <InfoModalButton
            label="Cerrados del mes"
            subtitle="Las cinco columnas, en orden"
            paragraphs={[
              'Cada fila es un vehículo con venta registrada en el mes. Las columnas van de la promesa al resultado: lo que se cotizó, lo que costó, cuánto nos desviamos, a cuánto se vendió y qué quedó.',
              'Un vehículo con dos ventas en el mes cuenta una sola vez, por la más reciente — el mismo desempate que usa el cálculo de margen.',
            ]}
            bullets={[
              {
                k: 'Cotizado',
                v: 'Total de la última cotización activa del vehículo.',
              },
              {
                k: 'Costo real',
                v: 'Suma de gastos vivos del vehículo, externos e internos.',
              },
              {
                k: 'Desviación',
                v: 'Cotizado − costo real. En rojo, nos pasamos del presupuesto.',
              },
              {
                k: 'Margen',
                v: 'Venta − costo real. Es la ganancia efectiva de esa unidad.',
              },
              {
                k: 'Vacíos',
                v: '"Sin cotización activa" y "Sin precio" se escriben con letras: un $0 se leería como "no ganamos nada", que es otra afirmación.',
              },
            ]}
          />
          {rows.length > 0 && (
            <SectionDrawerButton
              id="cerrados"
              label="Ver los cerrados del mes"
            />
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 border-t border-(--color-line) px-6 py-14 text-center">
          <Scale size={28} className="text-(--color-ink-faint)" aria-hidden />
          <p className="font-medium">
            {monthLabel} todavía no registra ventas cerradas
          </p>
          <p className="max-w-md text-sm text-(--color-ink-soft)">
            Un mes sin cierres no es un mes sin resultado: los gastos siguen
            corriendo y aparecen arriba, en gasto por categoría y en plata
            comprometida.
          </p>
          {emptyAction}
        </div>
      ) : (
        <TableContainer className="border-t border-(--color-line)">
          <Table>
            <thead>
              <TableHeadRow className="bg-(--color-paper-soft)">
                <TableHead>Vehículo</TableHead>
                <TableHead className="text-right">Cotizado</TableHead>
                <TableHead className="text-right">Costo real</TableHead>
                <TableHead className="text-right">
                  {head('Desviación', 'cotizado − real')}
                </TableHead>
                <TableHead className="text-right">Venta</TableHead>
                <TableHead className="text-right">
                  {head('Margen', 'venta − real')}
                </TableHead>
              </TableHeadRow>
            </thead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.vehicleId}>
                  <TableCell>
                    <div className="min-w-0">
                      <Link
                        href={vehicleHref(row.vehicleId)}
                        className="block truncate font-medium hover:text-(--color-copper-ink)"
                      >
                        {row.vehicleName}
                      </Link>
                      <span className="mt-0.5 block truncate text-xs text-(--color-ink-faint)">
                        Lote {row.lot} · {fmtDate(row.saleDate)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell nowrap className="text-right">
                    {row.quotedTotalUsd != null ? (
                      <span className="tabular text-(--color-ink-faint)">
                        {fmtUsd(row.quotedTotalUsd)}
                      </span>
                    ) : (
                      <span className="text-xs text-(--color-ink-faint)">
                        Sin cotización activa
                      </span>
                    )}
                  </TableCell>
                  <TableCell nowrap variant="soft" className="text-right">
                    <span className="tabular">{fmtUsd(row.realCostUsd)}</span>
                  </TableCell>
                  <TableCell nowrap className="text-right">
                    {row.costVarianceUsd != null ? (
                      <span
                        className={cn(
                          'tabular font-medium',
                          TONE_TEXT[amountTone(row.costVarianceUsd)],
                        )}
                      >
                        {signedUsd(row.costVarianceUsd)}
                      </span>
                    ) : (
                      <span className="text-xs text-(--color-ink-faint)">
                        —
                      </span>
                    )}
                  </TableCell>
                  <TableCell nowrap variant="soft" className="text-right">
                    {row.salePriceUsd != null ? (
                      <span className="tabular">
                        {fmtUsd(row.salePriceUsd)}
                      </span>
                    ) : (
                      <span className="text-xs text-(--color-ink-faint)">
                        Sin precio
                      </span>
                    )}
                  </TableCell>
                  <TableCell nowrap className="text-right">
                    {row.marginUsd != null ? (
                      <span
                        className={cn(
                          'tabular font-semibold',
                          TONE_TEXT[amountTone(row.marginUsd)],
                        )}
                      >
                        {fmtUsd(row.marginUsd)}
                      </span>
                    ) : (
                      <span className="text-xs text-(--color-ink-faint)">
                        Sin precio de venta
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <tfoot>
              <tr className="border-t border-(--color-line-strong) bg-(--color-paper-soft)">
                <TableCell className="font-medium text-(--color-ink-faint)">
                  Total · {rows.length} {rows.length === 1 ? 'venta' : 'ventas'}
                </TableCell>
                <TableCell nowrap className="text-right">
                  <span className="tabular font-medium text-(--color-ink-faint)">
                    {fmtUsd(totals.quotedUsd)}
                  </span>
                </TableCell>
                <TableCell nowrap variant="soft" className="text-right">
                  <span className="tabular font-medium">
                    {fmtUsd(totals.realCostUsd)}
                  </span>
                </TableCell>
                <TableCell nowrap className="text-right">
                  {variance != null ? (
                    <span
                      className={cn(
                        'tabular font-semibold',
                        TONE_TEXT[amountTone(variance)],
                      )}
                    >
                      {signedUsd(variance)}
                    </span>
                  ) : (
                    <span className="text-xs text-(--color-ink-faint)">—</span>
                  )}
                </TableCell>
                <TableCell nowrap variant="soft" className="text-right">
                  <span className="tabular font-medium">
                    {fmtUsd(totals.saleUsd)}
                  </span>
                </TableCell>
                <TableCell nowrap className="text-right">
                  <span
                    className={cn(
                      'tabular font-semibold',
                      TONE_TEXT[amountTone(totals.marginUsd)],
                    )}
                  >
                    {fmtUsd(totals.marginUsd)}
                  </span>
                </TableCell>
              </tr>
            </tfoot>
          </Table>
        </TableContainer>
      )}

      {(rowsWithoutPrice > 0 || truncated || withoutQuote > 0) && (
        <div className="border-t border-(--color-line) px-5 py-3 text-xs text-(--color-ink-faint)">
          {withoutQuote > 0 && (
            <p>
              El total de desviación compara solo las {totals.quotedRows}{' '}
              {totals.quotedRows === 1 ? 'venta' : 'ventas'} con cotización
              activa ({fmtUsd(totals.quotedUsd)} cotizados contra{' '}
              {fmtUsd(totals.quotedRealCostUsd)} de costo real): {withoutQuote}{' '}
              {withoutQuote === 1
                ? 'no tiene contra qué compararse y aportaría costo sin aportar cotizado'
                : 'no tienen contra qué compararse y aportarían costo sin aportar cotizado'}
              .
            </p>
          )}
          {rowsWithoutPrice > 0 && (
            <p>
              {rowsWithoutPrice}{' '}
              {rowsWithoutPrice === 1
                ? 'venta queda fuera de los totales de venta y margen porque no tiene'
                : 'ventas quedan fuera de los totales de venta y margen porque no tienen'}{' '}
              precio cargado.
            </p>
          )}
          {truncated && (
            <p>Mostrando las {rows.length} ventas más recientes del mes.</p>
          )}
        </div>
      )}
    </section>
  )
}
