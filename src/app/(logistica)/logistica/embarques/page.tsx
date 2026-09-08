import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { Ship } from 'lucide-react'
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
  SHIPMENTS_PAGE_SIZE,
} from '@/features/logistica/queries/shipments'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'

export const dynamic = 'force-dynamic'

/**
 * La lista **se conserva** (Decisión 4 del rediseño): el prototipo no la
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

  const [page, catalogs, formCatalogs] = await Promise.all([
    getShipmentsListData({ q: sp.q, status: sp.status, limit }),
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
    <section className="section space-y-6">
      <PageHeader
        title="Embarques"
        subtitle={`${page.total} ${
          page.total === 1 ? 'embarque' : 'embarques'
        }: agrupá vehículos en un contenedor o booking y operá sobre todos a la vez.`}
        action={
          permissions.canWriteShipments ? (
            <NewShipmentButton
              ports={formCatalogs.ports}
              contactCompanies={catalogs.contactCompanies}
            />
          ) : undefined
        }
      />

      <FilterBar
        placeholder="Buscar por referencia (booking / BL)…"
        extraFilters={[
          {
            param: 'status',
            label: 'Estado',
            options: [
              { value: 'planned', label: 'Planificado' },
              { value: 'in_transit', label: 'En tránsito' },
              { value: 'arrived', label: 'Arribado' },
              { value: 'closed', label: 'Cerrado' },
            ],
          },
        ]}
      />

      {page.items.length === 0 ? (
        <EmptyState
          icon={<Ship size={32} />}
          title="Sin embarques"
          description="Ajustá los filtros o creá un nuevo embarque."
        />
      ) : (
        <>
          <ShipmentsListClient list={page.items} />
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
