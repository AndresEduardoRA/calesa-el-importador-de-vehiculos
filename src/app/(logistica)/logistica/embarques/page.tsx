import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { Search, Ship } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import {
  NewShipmentButton,
  ShipmentsListClient,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  getShipmentFormCatalogs,
  getShipmentsListData,
  getShipmentStatusCounts,
  SHIPMENTS_PAGE_SIZE,
  type ShipmentStatusCounts,
} from '@/features/logistica/queries/shipments'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'
import { SHIPMENT_STATUS_LABEL } from '@/features/logistica/lib/shipment-status'
import type { ShipmentStatus } from '@/features/logistica/types'

export const dynamic = 'force-dynamic'

/**
 * La lista **se conserva**: el prototipo no la
 * dibuja, pero la nav le pone badge y el estado actual muestra 7 tarjetas —
 * era un hueco del prototipo, no una decisión de retirarla. Lo que cambió en
 * G7 es que la tarjeta **navega** a `/logistica/embarques/<id>` en vez de
 * abrir un drawer.
 *
 * Por eso esta página ya no carga `getBoardPhaseStates()`: existía solo para
 * alimentar el selector de fase del modal de lote, que ahora vive en la
 * página del embarque.
 *
 * **Paginada desde G11** (§E.5, deuda que quedó de G7). El cursor es `?n=`, el
 * mismo mecanismo que Declaraciones: un `<Link>` de servidor que sube el
 * límite, no un fetch de cliente — son decenas de tarjetas, no hace falta el
 * aparato de La cadena.
 */
export default async function EmbarquesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    status?: string
    open?: string
    n?: string
  }>
}) {
  const sp = await searchParams

  // Redirect 308 del deep link viejo. `?open=<id>` lo emitían cuatro
  // productores (el inicio de admin, `DeadlinesCard`, `Pertenece a` de la
  // ficha del vehículo y la Bandeja del día); los cuatro apuntan ya a la
  // página, pero el param sigue vivo en notificaciones ya mandadas, pestañas
  // abiertas y marcadores. Se compara contra el param CRUDO y antes de
  // renderizar nada, igual que `redirectedChainHref` en `logistica/page.tsx`.
  if (sp.open) {
    permanentRedirect(`/logistica/embarques/${sp.open}`)
  }

  const permissions = await getLogisticsPermissions()
  const limit = Math.max(
    SHIPMENTS_PAGE_SIZE,
    Number(sp.n) || SHIPMENTS_PAGE_SIZE,
  )

  const [page, statusCounts, catalogs, formCatalogs] = await Promise.all([
    getShipmentsListData({ q: sp.q, status: sp.status, limit }),
    getShipmentStatusCounts(),
    getLogisticsCatalogs(),
    // Puertos/navieras del form solo importan si se puede escribir — para un
    // asesor `getShipmentFormCatalogs` igual devolvería datos reales (ports es
    // de lectura abierta), pero el form ni se monta, así que no se desperdicia.
    permissions.canWriteShipments
      ? getShipmentFormCatalogs()
      : Promise.resolve({ ports: [] }),
  ])

  const remaining = page.total - page.items.length
  const nextHref = buildMoreHref(sp, limit + SHIPMENTS_PAGE_SIZE)

  return (
    <section className="section mx-auto w-full max-w-295 space-y-6">
      <PageHeader
        title="Embarques"
        subtitle={`${page.total} ${page.total === 1 ? 'embarque' : 'embarques'}`}
        action={
          permissions.canWriteShipments ? (
            <NewShipmentButton
              ports={formCatalogs.ports}
              contactCompanies={catalogs.contactCompanies}
            />
          ) : undefined
        }
      />

      <StatusTiles counts={statusCounts} q={sp.q} active={sp.status} />

      <FilterBar placeholder="Buscar por referencia (booking / BL)…" />

      {page.items.length === 0 ? (
        <EmbarquesEmptyState
          hasAnyShipmentEver={
            statusCounts.planned +
              statusCounts.in_transit +
              statusCounts.arrived +
              statusCounts.closed >
            0
          }
          hasPorts={formCatalogs.ports.length > 0}
          hasCarriers={catalogs.contactCompanies.length > 0}
          canWriteShipments={permissions.canWriteShipments}
        />
      ) : (
        <>
          <ShipmentsListClient
            list={page.items}
            canDelete={permissions.canWriteShipments}
          />
          {remaining > 0 && (
            <div className="flex justify-center">
              <Link href={nextHref} className="btn btn-secondary btn-sm">
                Ver {Math.min(remaining, SHIPMENTS_PAGE_SIZE)} más
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  )
}

/**
 * Dos vacíos distintos, y la diferencia importa: sin ningún embarque cargado
 * nunca la sugerencia es de SETUP (puertos/navieras, si faltan) o de crear el
 * primero; con embarques que existen pero el filtro no deja ninguno, la
 * sugerencia es de FILTRO. Mezclarlos —"Ajustá los filtros o creá un nuevo
 * embarque" siempre— es justo el bug que esta función reemplaza.
 */
function EmbarquesEmptyState({
  hasAnyShipmentEver,
  hasPorts,
  hasCarriers,
  canWriteShipments,
}: {
  hasAnyShipmentEver: boolean
  hasPorts: boolean
  hasCarriers: boolean
  canWriteShipments: boolean
}) {
  if (hasAnyShipmentEver) {
    return (
      <EmptyState
        icon={<Search size={32} />}
        title="Ningún embarque coincide con el filtro"
        description="Probá con otra referencia, o quitá el filtro de estado."
      />
    )
  }

  if (!canWriteShipments) {
    return (
      <EmptyState
        icon={<Ship size={32} />}
        title="Sin embarques todavía"
        description="Todavía no se registró ningún embarque."
      />
    )
  }

  if (!hasPorts || !hasCarriers) {
    const missing = [
      !hasPorts ? 'puertos' : null,
      !hasCarriers ? 'navieras' : null,
    ].filter(Boolean)
    return (
      <EmptyState
        icon={<Ship size={32} />}
        title="Sin embarques todavía"
        description={`Antes de crear el primero, cargá ${missing.join(' y ')}.`}
        action={
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
            {!hasPorts && (
              <Link
                href="/configuracion/puertos"
                className="text-sm font-medium text-(--color-copper-ink) hover:underline"
              >
                Administrar puertos
              </Link>
            )}
            {!hasCarriers && (
              <Link
                href="/configuracion/contactos"
                className="text-sm font-medium text-(--color-copper-ink) hover:underline"
              >
                Administrar navieras
              </Link>
            )}
          </div>
        }
      />
    )
  }

  return (
    <EmptyState
      icon={<Ship size={32} />}
      title="Sin embarques todavía"
      description="Creá el primero con «Nuevo embarque», arriba."
    />
  )
}

/** El «Ver N más» conserva los filtros y solo sube `n`. `open` no viaja: es un
 *  deep link viejo que esta página redirige antes de llegar acá. */
function buildMoreHref(
  sp: { q?: string; status?: string },
  next: number,
): string {
  const params = new URLSearchParams()
  if (sp.q) {
    params.set('q', sp.q)
  }
  if (sp.status) {
    params.set('status', sp.status)
  }
  params.set('n', String(next))
  return `/logistica/embarques?${params.toString()}`
}

const STATUS_TILES: ShipmentStatus[] = [
  'planned',
  'in_transit',
  'arrived',
  'closed',
]

/**
 * Las cuatro tiles de `docs/rediseno/logistica.dc.html` — el mismo filtro
 * `?status=` que ya resolvía `FilterBar`, pero como el atajo de un clic que
 * dibuja el prototipo. Son links de servidor, no estado de cliente: togglear
 * una tile reemplaza a `FilterBar` como forma de fijar el estado, así que acá
 * no se repite ese control (`extraFilters` de la lista de arriba se sacó a
 * propósito).
 */
function StatusTiles({
  counts,
  q,
  active,
}: {
  counts: ShipmentStatusCounts
  q: string | undefined
  active: string | undefined
}) {
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      {STATUS_TILES.map((status) => {
        const isActive = active === status
        const params = new URLSearchParams()
        if (q) {
          params.set('q', q)
        }
        if (!isActive) {
          params.set('status', status)
        }
        const qs = params.toString()
        return (
          <Link
            key={status}
            href={qs ? `/logistica/embarques?${qs}` : '/logistica/embarques'}
            className="rounded-xl border px-3.5 py-3 text-left transition-colors"
            style={{
              borderColor: isActive
                ? 'var(--color-copper)'
                : 'var(--color-line)',
              background: isActive
                ? 'var(--color-copper-soft)'
                : 'var(--color-surface)',
            }}
          >
            <span className="tabular block text-xl font-semibold text-(--color-ink)">
              {counts[status]}
            </span>
            <span className="mt-1 block text-xs text-(--color-ink-faint)">
              {SHIPMENT_STATUS_LABEL[status]}
            </span>
          </Link>
        )
      })}
    </div>
  )
}
