import Link from 'next/link'
import { withReturnTo } from '@/lib/return-to'
import { fmtDate } from '@/lib/dates'
import { formatAmount } from '../../lib/money'
import type { ProjectQuotes } from '../../types'
import { CotizarRepuestosButton } from './cotizar-repuestos-button'
import { QuoteStatusBadge } from './quote-status-badge'

/**
 * La sección «Cotizaciones» del detalle de un proyecto: las cotizaciones de ese proyecto
 * con su estado y el total de cada bloque, y «Cotizar repuestos» para armar una nueva.
 *
 * **Lleva costos**: sólo se monta con `parts.quote.write` o `parts.cost.read` (la página
 * decide; la base lo exige igual, RLS de las dos tablas). Los totales son los **guardados**
 * en las líneas, no un recálculo con la configuración de hoy.
 *
 * Server Component: el único hijo de cliente es el botón (necesita la URL actual para el
 * `returnTo`).
 */
export function ProjectQuotesSection({
  projectId,
  data,
  canQuote,
  projectClosed,
}: {
  projectId: string
  data: ProjectQuotes
  canQuote: boolean
  projectClosed: boolean
}) {
  const projectHref = `/repuestos/proyectos/${projectId}`

  return (
    <section
      aria-labelledby="cotizaciones-titulo"
      data-quotes-section
      className="min-w-0 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="cotizaciones-titulo" className="m-0 text-lg font-bold">
          Cotizaciones
        </h2>
        {canQuote && (
          <CotizarRepuestosButton
            projectId={projectId}
            {...(projectClosed
              ? {
                  disabledReason:
                    'El proyecto está cerrado: reabrilo antes de cotizar.',
                }
              : {})}
          />
        )}
      </div>

      {data.truncated && (
        <p
          role="status"
          className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
        >
          Este proyecto tiene más líneas de cotización de las que se pueden
          mostrar de una vez: algún total puede estar incompleto.
        </p>
      )}

      {data.quotes.length === 0 ? (
        <p className="card m-0 px-4 py-5 text-center text-sm text-(--color-ink-soft)">
          Todavía no hay cotizaciones de repuestos para este proyecto.
        </p>
      ) : (
        <div className="card min-w-0 p-0">
          <div className="relative overflow-x-auto">
            <table className="w-full border-collapse text-[12.5px]">
              <thead>
                <tr className="border-b border-(--color-line) bg-(--color-paper-soft) text-left text-[10.5px] tracking-[0.08em] uppercase text-(--color-ink-faint)">
                  <th scope="col" className="px-3 py-2 font-medium">
                    Fecha
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Estado
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Importado
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Local
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    Por
                  </th>
                  <th scope="col" className="w-20 px-3 py-2">
                    <span className="sr-only">Abrir</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.quotes.map((q) => (
                  <tr
                    key={q.id}
                    data-quote-row
                    data-quote-id={q.id}
                    data-quote-status={q.status}
                    className="border-b border-(--color-line)/60 hover:bg-(--color-surface-2)"
                  >
                    <td className="px-3 py-2 whitespace-nowrap">
                      {fmtDate(q.createdAt)}
                    </td>
                    <td className="px-3 py-2">
                      <QuoteStatusBadge status={q.status} />
                      {q.incomplete > 0 && (
                        <span className="ml-2 text-[11px] text-(--color-copper-ink)">
                          faltan montos
                        </span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-right font-mono tabular-nums"
                      data-field="import-total"
                    >
                      {q.importLines > 0 ? (
                        formatAmount(q.importTotal, q.currency)
                      ) : (
                        <span className="text-(--color-ink-faint)">—</span>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-right font-mono tabular-nums"
                      data-field="local-total"
                    >
                      {q.localLines > 0 ? (
                        formatAmount(q.localTotal, q.currency)
                      ) : (
                        <span className="text-(--color-ink-faint)">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-(--color-ink-soft)">
                      {q.createdByName ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <Link
                        href={withReturnTo(
                          `/cotizaciones-repuestos/${q.id}`,
                          projectHref,
                        )}
                        className="font-medium text-(--color-copper-ink) hover:underline"
                      >
                        {q.status === 'draft' && canQuote ? 'Editar' : 'Ver'}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
