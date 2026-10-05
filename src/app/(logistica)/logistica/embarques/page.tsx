import { permanentRedirect, redirect } from 'next/navigation'
import { Ship } from 'lucide-react'
import { EmptyState, PageHeader } from '@/components/ui/ui'
import { FilterShell } from '@/components/ui/filters'
import { PaginationBar } from '@/components/ui/pagination'
import {
  NewShipmentGroupButton,
  ShipmentGroupCard,
  ShipmentGroupsFilteredEmpty,
} from '@/features/logistica/components/shipment-group'
import {
  buildShipmentGroupFilterGroups,
  hasShipmentGroupFilters,
  parseShipmentGroupFilters,
} from '@/features/logistica/lib/shipment-groups'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import { getLogisticsReadsAll } from '@/features/logistica/lib/vehicle-scope'
import {
  getShipmentGroupsData,
  legacyShipmentHref,
} from '@/features/logistica/queries/shipment-groups'
import type { FilterSearchParams } from '@/lib/filter-params'

export const dynamic = 'force-dynamic'

/** `?page=` → entero ≥ 1; cualquier basura cae a la primera página. */
function parsePage(raw: string | undefined): number {
  const n = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100_000) : 1
}

/**
 * «Embarques»: los vehículos USA agrupados por su referencia de embarque (booking / BL), con su
 * naviera, sus puertos y su llegada estimada. Desde el paso de Embarques
 * (docs/auditoria-coherencia.md, H4–H7) es una **vista sobre el transporte** de cada vehículo
 * (`vehicle_transport`), como `/china/contenedores` (C4) y `/repuestos/contenedores` (B8): no
 * hay una entidad «embarque» con sus propios datos. `shipments` quedó congelada.
 *
 * Por defecto se ven los embarques con algún vehículo en una fase que **no** es final; con
 * `?terminados=1` vuelven los terminados y con `?fase=` se mira una fase puntual. Desde el 2026-10-05
 * tiene entrada en el menú de Logística (revocación de la política del 2026-09-23).
 */
export default async function EmbarquesPage({
  searchParams,
}: {
  searchParams: Promise<FilterSearchParams>
}) {
  const sp = await searchParams

  // El deep link viejo `?open=<id de shipments>`: va al grupo de su referencia, o se queda acá.
  if (sp['open']) {
    permanentRedirect(await legacyShipmentHref(sp['open']))
  }

  const page = parsePage(sp['page'])
  const filters = parseShipmentGroupFilters(sp)
  const [permissions, data, readsAll] = await Promise.all([
    getLogisticsPermissions(),
    getShipmentGroupsData(sp, page),
    getLogisticsReadsAll(),
  ])

  // Una página más allá del final: vuelve a la primera en vez de un vacío engañoso.
  if (page > 1 && data.groups.length === 0 && data.total === 0) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(sp)) {
      if (value && key !== 'page') {
        params.set(key, value)
      }
    }
    const qs = params.toString()
    redirect(qs ? `/logistica/embarques?${qs}` : '/logistica/embarques')
  }

  return (
    <section className="section mx-auto w-full max-w-295 min-w-0 space-y-6">
      <PageHeader
        title="Embarques"
        subtitle="Los vehículos que comparten una referencia de embarque, con su naviera, sus puertos y su llegada estimada."
        action={
          permissions.canWriteTransport ? (
            <NewShipmentGroupButton scopedSearch={!readsAll} />
          ) : undefined
        }
      />

      <FilterShell
        storageKey="logistica-embarques"
        searchPlaceholder="Buscar por referencia (booking / BL)…"
        groups={buildShipmentGroupFilterGroups(
          data.states.map((s) => ({
            value: s.id,
            label: s.isActive ? s.name : `${s.name} (jubilada)`,
            ...(s.color ? { color: s.color } : {}),
          })),
        )}
      >
        {data.groups.length === 0 ? (
          hasShipmentGroupFilters(filters) ? (
            <ShipmentGroupsFilteredEmpty />
          ) : (
            <EmptyState
              icon={<Ship size={32} />}
              title="No hay embarques en curso"
              description="Un embarque aparece acá cuando un vehículo tiene una referencia de embarque (booking / BL) y todavía no terminó su recorrido. La referencia se carga en el transporte del vehículo, o con «Nuevo embarque»."
            />
          )
        ) : (
          <>
            {data.truncated && (
              <p
                role="status"
                className="m-0 rounded-lg border border-(--color-line) bg-(--color-paper-soft) px-3 py-2 text-[12.5px] text-(--color-ink-soft)"
              >
                Esta página trae más vehículos de los que se pueden mostrar de
                una vez: afiná los filtros para ver el resto.
              </p>
            )}
            <div className="grid gap-2.5">
              {data.groups.map((g) => (
                <ShipmentGroupCard key={g.reference} group={g} />
              ))}
            </div>
            <PaginationBar
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              searchParams={sp}
              basePath="/logistica/embarques"
            />
          </>
        )}
      </FilterShell>
    </section>
  )
}
