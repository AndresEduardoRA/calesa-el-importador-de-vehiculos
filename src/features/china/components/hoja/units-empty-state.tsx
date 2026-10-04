import Link from 'next/link'
import { ArrowRight, FileText, Workflow } from 'lucide-react'
import type { ChinaPermissions } from '../../types'

/**
 * El estado vacío de `/china`: todavía no hay ninguna unidad. Una unidad nace de una **cotización
 * China final**, y antes de crear la primera hay que tener el flujo armado (al menos una fase
 * inicial). Cada paso lleva a quien puede hacerlo a su pantalla; a quien no, le dice quién lo hace
 * en vez de mostrarle un enlace que daría un 404.
 *
 * Server Component, sin estado.
 */
export function UnitsEmptyState({
  permissions,
}: {
  permissions: ChinaPermissions
}) {
  return (
    <div className="card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="m-0 text-lg font-semibold text-(--color-ink)">
          Todavía no hay unidades China
        </h2>
        <p className="m-0 mt-1 max-w-2xl text-sm leading-relaxed text-(--color-ink-soft)">
          Acá van a aparecer las unidades vendidas en una cotización China, cada
          una con su fase y su transporte. Antes de crear la primera hay dos
          cosas que dejar listas.
        </p>
      </div>

      <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        <li className="flex flex-col gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-(--color-ink)">
            <Workflow size={16} className="shrink-0" /> El flujo de fases
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
            Las fases por las que pasa cada unidad, desde que se vende hasta que
            se entrega, con una fase inicial.
          </p>
          {permissions.canConfigureFlow ? (
            <Link
              href="/configuracion/flujos?flujo=china"
              className="btn btn-copper btn-sm mt-auto self-start"
            >
              Armar el flujo <ArrowRight size={13} />
            </Link>
          ) : (
            <p className="m-0 mt-auto text-[12px] text-(--color-ink-faint)">
              Lo arma el dueño o un administrador.
            </p>
          )}
        </li>

        <li className="flex flex-col gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-(--color-ink)">
            <FileText size={16} className="shrink-0" /> Una venta China
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
            En una cotización China final, el panel «Unidades China» crea las
            unidades de la venta.
          </p>
          {permissions.canWrite ? (
            <Link
              href="/cotizaciones"
              className="btn btn-copper btn-sm mt-auto self-start"
            >
              Ir a las cotizaciones <ArrowRight size={13} />
            </Link>
          ) : (
            <p className="m-0 mt-auto text-[12px] text-(--color-ink-faint)">
              Las crea quien tiene permiso para anotar unidades.
            </p>
          )}
        </li>
      </ol>
    </div>
  )
}
