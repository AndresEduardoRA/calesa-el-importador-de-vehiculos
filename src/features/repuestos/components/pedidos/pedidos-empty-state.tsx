import Link from 'next/link'
import { ArrowRight, ListChecks, Workflow } from 'lucide-react'
import { PARTS_CATALOGS } from '../../lib/parts-catalogs'
import type { PartsPermissions } from '../../types'

/**
 * El estado vacío de `/repuestos`: todavía no hay ningún pedido, y antes de
 * cargar el primero hay dos cosas que dejar listas — los catálogos y el flujo
 * de fases. Cada paso lleva a quien puede hacerlo a su pantalla; a quien no,
 * le dice quién lo hace en vez de mostrarle un enlace que daría un 404.
 *
 * Server Component, sin estado: `loadedCatalogs` llega contado.
 */
export function PedidosEmptyState({
  permissions,
  loadedCatalogs,
}: {
  permissions: PartsPermissions
  /** Cuántos de los cinco catálogos ya tienen al menos un valor activo. */
  loadedCatalogs: number
}) {
  const total = PARTS_CATALOGS.length
  const catalogsDone = loadedCatalogs >= total

  return (
    <div className="card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="m-0 text-lg font-semibold text-(--color-ink)">
          Todavía no hay repuestos cargados
        </h2>
        <p className="m-0 mt-1 max-w-2xl text-sm leading-relaxed text-(--color-ink-soft)">
          Acá van a aparecer los pedidos de repuestos de cada vehículo. Antes de
          cargar el primero hay dos cosas que dejar listas.
        </p>
      </div>

      <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-2">
        <li className="flex flex-col gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-(--color-ink)">
            <ListChecks size={16} className="shrink-0" /> Los catálogos
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
            Condiciones, vías de transporte, tipos de pieza, países de origen y
            tipos de documento.{' '}
            <span className="font-medium text-(--color-ink)">
              {loadedCatalogs} de {total}
            </span>{' '}
            ya tienen valores.
          </p>
          {permissions.canWriteCatalog ? (
            <Link
              href="/repuestos/catalogos"
              className="btn btn-copper btn-sm mt-auto self-start"
            >
              {catalogsDone ? 'Revisar los catálogos' : 'Cargar los catálogos'}{' '}
              <ArrowRight size={13} />
            </Link>
          ) : (
            <Link
              href="/repuestos/catalogos"
              className="mt-auto inline-flex items-center gap-1 self-start text-[12.5px] font-medium text-(--color-copper-ink)"
            >
              Ver los catálogos <ArrowRight size={13} />
            </Link>
          )}
        </li>

        <li className="flex flex-col gap-2 rounded-xl border border-(--color-line) bg-(--color-paper-soft) p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-(--color-ink)">
            <Workflow size={16} className="shrink-0" /> El flujo de fases
          </div>
          <p className="m-0 text-[12.5px] leading-relaxed text-(--color-ink-soft)">
            Las fases por las que pasa cada repuesto, desde que se compra hasta
            que se entrega, y qué hace falta para pasar de una a otra.
          </p>
          {permissions.canConfigureFlow ? (
            <Link
              href="/configuracion/flujos?flujo=repuestos"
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
      </ol>

      {!permissions.canWriteCatalog && !permissions.canConfigureFlow && (
        <p className="m-0 text-[12px] text-(--color-ink-faint)">
          Tu rol no puede configurar nada de esto. Pedile a quien administra
          repuestos que lo deje listo.
        </p>
      )}
    </div>
  )
}
