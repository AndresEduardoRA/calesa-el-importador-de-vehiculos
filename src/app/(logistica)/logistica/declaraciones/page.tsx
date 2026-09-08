import Link from 'next/link'
import { permanentRedirect } from 'next/navigation'
import { FileStack } from 'lucide-react'
import { PageHeader, EmptyState } from '@/components/ui/ui'
import { FilterBar } from '@/components/ui/filter-bar'
import { boliviaToday } from '@/lib/dates'
import {
  NewCustomsDeclarationButton,
  CustomsTable,
} from '@/features/logistica/components'
import { getLogisticsPermissions } from '@/features/logistica/queries/logistics-permissions'
import {
  CUSTOMS_PAGE_SIZE,
  getCustomsDeclarationsListData,
} from '@/features/logistica/queries/customs'
import { getLogisticsCatalogs } from '@/features/logistica/queries/catalogs'

export const dynamic = 'force-dynamic'

/**
 * `Declaraciones` (§B.6). Desde G8 el listado es una **tabla** y el detalle es
 * una **página** (`declaraciones/[id]`), no un drawer.
 *
 * `?open=<id>` es ahora un **308 a la página de detalle**, no un drawer. G11
 * migró los cuatro productores que lo emitían y borró `CustomsOpenDrawer`; el
 * redirect queda como red para los enlaces ya emitidos —notificaciones
 * mandadas, pestañas abiertas, marcadores—. De paso arregla un bug del puente
 * que se lleva por delante: `CustomsOpenDrawer` resolvía el id contra
 * `page.items`, o sea contra la PRIMERA página, así que un `?open=` de una DUI
 * más allá de la fila 20 no abría nada y no decía nada.
 */
export default async function DeclaracionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string
    aforo?: string
    open?: string
    n?: string
  }>
}) {
  const sp = await searchParams

  // Antes de renderizar nada y contra el param CRUDO, igual que
  // `embarques/page.tsx` y que `redirectedChainHref` en `logistica/page.tsx`.
  if (sp.open) {
    permanentRedirect(`/logistica/declaraciones/${sp.open}`)
  }

  const permissions = await getLogisticsPermissions()
  const limit = Math.max(CUSTOMS_PAGE_SIZE, Number(sp.n) || CUSTOMS_PAGE_SIZE)

  const [page, catalogs] = await Promise.all([
    getCustomsDeclarationsListData({ q: sp.q, aforo: sp.aforo, limit }),
    getLogisticsCatalogs(),
  ])

  // Los dos números del subtítulo son derivados y salen del mismo `case` de
  // `logistics_customs_tax_status()` que pinta cada fila, así que no pueden
  // contradecirla. «Vencidas» es vencida Y sin pagar, en todo el alcance —
  // el mismo número que el badge de la sidebar.
  const subtitle = [
    `${page.total} ${page.total === 1 ? 'declaración aduanera' : 'declaraciones aduaneras'}, ordenadas por el plazo de tributos.`,
    page.overdue == null
      ? null
      : page.overdue === 0
        ? 'Ninguna vencida.'
        : `${page.overdue} ${page.overdue === 1 ? 'ya está vencida' : 'ya están vencidas'}.`,
  ]
    .filter((p) => p != null)
    .join(' ')

  const remaining = page.total - page.items.length
  const nextHref = buildMoreHref(sp, limit + CUSTOMS_PAGE_SIZE)

  return (
    <section className="section space-y-6">
      <PageHeader
        title="Declaraciones"
        subtitle={subtitle}
        action={
          permissions.canWriteCustoms ? (
            <NewCustomsDeclarationButton brokers={catalogs.contactCompanies} />
          ) : undefined
        }
      />

      <FilterBar
        placeholder="Buscar por número de DUI…"
        extraFilters={[
          {
            param: 'aforo',
            label: 'Canal de aforo',
            options: [
              { value: 'green', label: 'Verde' },
              { value: 'yellow', label: 'Amarillo' },
              { value: 'red', label: 'Rojo' },
            ],
          },
        ]}
      />

      {page.items.length === 0 ? (
        <EmptyState
          icon={<FileStack size={32} />}
          title="Sin declaraciones"
          description="Ajustá los filtros o creá una nueva declaración."
        />
      ) : (
        <>
          <CustomsTable
            declarations={page.items}
            today={boliviaToday()}
            canWriteCustoms={permissions.canWriteCustoms}
            canWriteExpenses={permissions.canWriteExpenses}
          />
          {remaining > 0 && (
            <div className="flex justify-center">
              <Link href={nextHref} className="btn btn-secondary btn-sm">
                Ver {Math.min(remaining, CUSTOMS_PAGE_SIZE)} más
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  )
}

/** El «Ver N más» conserva los filtros y solo sube `n`. Es un enlace de
 *  servidor y no un fetch de cliente: la pantalla tiene 6 filas, no hace falta
 *  el aparato de La cadena. */
function buildMoreHref(
  sp: { q?: string; aforo?: string },
  next: number,
): string {
  const params = new URLSearchParams()
  if (sp.q) {
    params.set('q', sp.q)
  }
  if (sp.aforo) {
    params.set('aforo', sp.aforo)
  }
  params.set('n', String(next))
  return `/logistica/declaraciones?${params.toString()}`
}
